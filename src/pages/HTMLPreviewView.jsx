import React, { useState, useRef, useEffect } from "react";
import "../App.css";

// Helper function to normalize URLs for matching
const normalizeUrl = (url) => {
  if (!url) return "";
  
  // Trim whitespace first (important for pasted data)
  const cleanUrl = url.trim();
  
  try {
    // Remove protocol, www, trailing slashes, and normalize
    const urlObj = new URL(cleanUrl.startsWith("http") ? cleanUrl : `https://${cleanUrl}`);
    // Normalize: lowercase hostname + pathname (no trailing slash) + search params
    const hostname = urlObj.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = urlObj.pathname.replace(/\/$/, "");
    const search = urlObj.search;
    return hostname + pathname + search;
  } catch {
    // If URL parsing fails, just clean the string
    return cleanUrl.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "").toLowerCase();
  }
};

// Alternative URL matching - extracts key parts for comparison
const extractUrlKey = (url) => {
  if (!url) return "";
  const cleanUrl = url.trim();
  
  try {
    const urlObj = new URL(cleanUrl.startsWith("http") ? cleanUrl : `https://${cleanUrl}`);
    // Get pathname and search without trailing slash
    const pathname = urlObj.pathname.replace(/\/$/, "").toLowerCase();
    const search = urlObj.search.toLowerCase();
    return pathname + search;
  } catch {
    // Fallback: extract path-like portion
    return cleanUrl.replace(/^https?:\/\/[^\/]+/, "").replace(/\/$/, "").toLowerCase();
  }
};

// Generate color based on click count (heatmap style)
const getColorForClicks = (clicks, maxClicks) => {
  if (maxClicks === 0) return "#e3f2fd"; // Light blue for zero
  
  // Normalize to 0-1 range
  const intensity = Math.min(clicks / maxClicks, 1);
  
  // Color scale: light blue (low) -> blue -> purple -> red (high)
  if (intensity < 0.25) {
    // Light blue to blue
    const t = intensity / 0.25;
    const r = Math.round(227 + (33 - 227) * t);
    const g = Math.round(242 + (150 - 242) * t);
    const b = Math.round(253 + (243 - 253) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else if (intensity < 0.5) {
    // Blue to purple
    const t = (intensity - 0.25) / 0.25;
    const r = Math.round(33 + (156 - 33) * t);
    const g = Math.round(150 + (39 - 150) * t);
    const b = Math.round(243 + (176 - 243) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else if (intensity < 0.75) {
    // Purple to orange
    const t = (intensity - 0.5) / 0.25;
    const r = Math.round(156 + (255 - 156) * t);
    const g = Math.round(39 + (152 - 39) * t);
    const b = Math.round(176 + (0 - 176) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else {
    // Orange to red
    const t = (intensity - 0.75) / 0.25;
    const r = Math.round(255 + (244 - 255) * t);
    const g = Math.round(152 + (67 - 152) * t);
    const b = Math.round(0);
    return `rgb(${r}, ${g}, ${b})`;
  }
};

const HTMLPreviewView = () => {
  const [uploadedHtml, setUploadedHtml] = useState("");
  const [analyticsData, setAnalyticsData] = useState("");
  const [coloredHtml, setColoredHtml] = useState("");
  const [analyticsMap, setAnalyticsMap] = useState(new Map());
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [highlightedUrl, setHighlightedUrl] = useState(null);
  const fileInputRef = useRef(null);
  const iframeRef = useRef(null);

  // Function to scroll to and highlight a specific link in the iframe
  const scrollToLink = (url) => {
    if (!iframeRef.current) return;
    
    try {
      const iframeDoc = iframeRef.current.contentDocument || iframeRef.current.contentWindow?.document;
      if (!iframeDoc) return;
      
      // Find the link element with matching URL or data-clicks attribute
      const urlKey = extractUrlKey(url);
      const links = iframeDoc.querySelectorAll("a[href]");
      
      let targetElement = null;
      
      for (const link of links) {
        const href = link.getAttribute("href");
        if (!href) continue;
        
        const linkKey = extractUrlKey(href);
        const normalizedHref = normalizeUrl(href);
        const normalizedUrl = normalizeUrl(url);
        
        if (linkKey === urlKey || normalizedHref === normalizedUrl || 
            href.trim().toLowerCase() === url.trim().toLowerCase()) {
          // Find the visual element to highlight (table or the link itself)
          const innerTable = link.querySelector("table[data-clicks]");
          targetElement = innerTable || link;
          break;
        }
      }
      
      if (targetElement) {
        // Scroll into view
        targetElement.scrollIntoView({ behavior: "smooth", block: "center" });
        
        // Add temporary highlight animation
        const originalOutline = targetElement.style.outline;
        const originalOutlineOffset = targetElement.style.outlineOffset;
        const originalTransition = targetElement.style.transition;
        
        targetElement.style.transition = "outline 0.2s ease";
        targetElement.style.outline = "3px solid #FF6B00";
        targetElement.style.outlineOffset = "4px";
        
        // Remove highlight after animation
        setTimeout(() => {
          targetElement.style.outline = originalOutline || "";
          targetElement.style.outlineOffset = originalOutlineOffset || "";
          targetElement.style.transition = originalTransition || "";
        }, 2000);
        
        setHighlightedUrl(url);
        setTimeout(() => setHighlightedUrl(null), 2000);
      }
    } catch (e) {
      console.error("Error scrolling to link:", e);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Only accept HTML files
    if (!file.type.includes("html") && !file.name.endsWith(".html")) {
      alert("Please upload an HTML file");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result;
      if (typeof content === "string") {
        setUploadedHtml(content);
      }
    };
    reader.onerror = () => {
      alert("Error reading file");
    };
    reader.readAsText(file);
  };

  const handleAnalyticsChange = (event) => {
    setAnalyticsData(event.target.value);
  };

  const parseAnalyticsData = () => {
    const lines = analyticsData.split("\n").filter(line => line.trim());
    const map = new Map();
    
    lines.forEach(line => {
      // Skip comment lines
      if (line.trim().startsWith("#")) return;
      
      // Split by tab or multiple spaces
      const parts = line.trim().split(/\t|\s{2,}/).filter(part => part.trim());
      if (parts.length >= 2) {
        const url = parts[0].trim();
        const clicks = parseInt(parts[1].trim(), 10);
        if (!isNaN(clicks) && url) {
          const normalizedUrl = normalizeUrl(url);
          const urlKey = extractUrlKey(url);
          // Store URL, normalized version, and key for matching
          map.set(normalizedUrl, { url, clicks, normalizedUrl, urlKey });
        }
      }
    });
    
    return map;
  };

  const colorizeHtml = () => {
    if (!uploadedHtml) {
      alert("Please upload an HTML file first");
      return;
    }

    const analytics = parseAnalyticsData();
    if (analytics.size === 0) {
      alert("Please provide analytics data in the format: URL <space/tab> click_count");
      return;
    }

    setAnalyticsMap(analytics);
    
    // Create a temporary DOM to parse and modify HTML
    const parser = new DOMParser();
    const doc = parser.parseFromString(uploadedHtml, "text/html");
    
    // Find all links
    const links = doc.querySelectorAll("a[href]");
    const maxClicks = Math.max(...Array.from(analytics.values()).map(v => v.clicks), 0);
    
    let matchedCount = 0;
    
    // Helper to find analytics match for a URL
    const findMatch = (href) => {
      if (!href) return null;
      
      const normalizedHref = normalizeUrl(href);
      const hrefKey = extractUrlKey(href);
      
      // Try exact match first
      let match = analytics.get(normalizedHref);
      if (match) return match;
      
      // Try matching by URL key (pathname + search)
      for (const [, value] of analytics.entries()) {
        const analyticsKey = extractUrlKey(value.url);
        if (hrefKey === analyticsKey) {
          return value;
        }
      }
      
      // Try partial matching (pathname contains or is contained)
      for (const [, value] of analytics.entries()) {
        const analyticsKey = extractUrlKey(value.url);
        const hrefClean = href.trim().toLowerCase();
        const urlClean = value.url.trim().toLowerCase();
        
        // Check if paths match or one contains the other
        if (hrefKey && analyticsKey && (hrefKey.includes(analyticsKey) || analyticsKey.includes(hrefKey))) {
          return value;
        }
        
        // Direct URL comparison (with/without trailing slash, etc.)
        if (hrefClean === urlClean || 
            hrefClean.replace(/\/$/, "") === urlClean.replace(/\/$/, "")) {
          return value;
        }
      }
      
      return null;
    };
    
    links.forEach(link => {
      const href = link.getAttribute("href");
      if (!href) return;
      
      const match = findMatch(href);
      if (!match) return;
      
      matchedCount++;
      const color = getColorForClicks(match.clicks, maxClicks);
      const clicksText = match.clicks.toString();
      
      // Check what type of link this is
      const innerTable = link.querySelector("table.story_box, table.top_news_box, table.news_box, table.ending_box, table.new_box, table.markets_box, table.sports_box, table.whale_box, table.last_word_box");
      const innerImg = link.querySelector("img");
      const linkText = link.textContent?.trim() || "";
      const isTextOnlyLink = linkText.length > 0 && link.children.length === 0;
      
      if (innerTable) {
        // For links wrapping content tables (market cards), add a full colored outline like image boxes
        const currentTableStyle = innerTable.getAttribute("style") || "";
        const borderWidth = Math.max(3, Math.min(5, Math.floor(match.clicks / 20))); // 3-5px width
        
        const newTableStyle = `${currentTableStyle}; outline: ${borderWidth}px solid ${color} !important; outline-offset: 2px !important; box-shadow: 0 0 ${borderWidth * 2}px ${color}40 !important;`.trim();
        innerTable.setAttribute("style", newTableStyle);
        innerTable.setAttribute("title", `${clicksText} clicks`);
        innerTable.setAttribute("data-clicks", clicksText);
        link.setAttribute("data-clicks", clicksText);
      } else if (innerImg && !isTextOnlyLink) {
        // For image links (like header logo, social icons), add a colored border to the image
        const currentImgStyle = innerImg.getAttribute("style") || "";
        const borderWidth = Math.max(2, Math.min(4, Math.floor(match.clicks / 25)));
        innerImg.setAttribute("style", `${currentImgStyle}; outline: ${borderWidth}px solid ${color} !important; outline-offset: 2px !important;`.trim());
        innerImg.setAttribute("title", `${clicksText} clicks`);
        innerImg.setAttribute("data-clicks", clicksText);
        link.setAttribute("data-clicks", clicksText);
      } else {
        // For text-only links (like "See all Breaking →"), use colored outline like boxes
        const currentStyle = link.getAttribute("style") || "";
        const borderWidth = Math.max(2, Math.min(4, Math.floor(match.clicks / 25)));
        link.setAttribute(
          "style",
          `${currentStyle}; outline: ${borderWidth}px solid ${color} !important; outline-offset: 2px !important; border-radius: 4px !important; padding: 2px 6px !important; box-shadow: 0 0 ${borderWidth * 2}px ${color}30 !important;`.trim()
        );
        link.setAttribute("title", `${clicksText} clicks`);
        link.setAttribute("data-clicks", clicksText);
      }
    });
    
    // Inject CSS to ensure styles work in iframe
    const head = doc.head || doc.getElementsByTagName("head")[0] || doc.documentElement;
    let styleElement = doc.getElementById("analytics-coloring-styles");
    if (!styleElement) {
      styleElement = doc.createElement("style");
      styleElement.id = "analytics-coloring-styles";
      styleElement.type = "text/css";
      head.appendChild(styleElement);
    }
    
    // Add CSS rules for link coloring
    styleElement.textContent = `
      table[data-clicks] {
        transition: all 0.15s ease !important;
      }
      table[data-clicks]:hover {
        transform: translateX(4px) !important;
      }
      a[data-clicks] {
        transition: all 0.15s ease !important;
      }
      a[data-clicks]:hover {
        opacity: 0.85 !important;
      }
      img[data-clicks] {
        transition: all 0.15s ease !important;
      }
    `;
    
    const coloredHtmlString = doc.documentElement.outerHTML;
    setColoredHtml(coloredHtmlString);
    setShowAnalytics(true);
    
    if (matchedCount === 0) {
      alert("No matching links found. Make sure URLs in analytics data match links in HTML.");
    }
  };

  // Use colored HTML if analytics are shown, otherwise use original
  const displayHtml = showAnalytics && coloredHtml ? coloredHtml : uploadedHtml;

  // Adjust iframe height to match content (similar to Home.jsx)
  useEffect(() => {
    if (!displayHtml || !iframeRef.current) return;

    const iframe = iframeRef.current;
    const adjustHeight = () => {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (!iframeDoc) return;

        const body = iframeDoc.body;
        const html = iframeDoc.documentElement;
        const contentHeight = Math.max(
          body?.scrollHeight || 0,
          body?.offsetHeight || 0,
          html?.clientHeight || 0,
          html?.scrollHeight || 0,
          html?.offsetHeight || 0
        );

        if (contentHeight > 0) {
          iframe.style.height = `${contentHeight}px`;
          iframe.style.overflow = "auto";
        }
      } catch (e) {
        // Silently handle height adjustment errors
      }
    };

    // Wait for iframe to load
    if (iframe.contentDocument?.readyState === "complete") {
      adjustHeight();
    } else {
      iframe.onload = adjustHeight;
    }

    // Also try after a short delay for async content
    setTimeout(adjustHeight, 100);
    setTimeout(adjustHeight, 500);
  }, [displayHtml]);

  // Get sorted analytics data for sidebar
  const sortedAnalytics = Array.from(analyticsMap.values())
    .sort((a, b) => b.clicks - a.clicks);
  const maxClicks = sortedAnalytics.length > 0 ? sortedAnalytics[0].clicks : 0;
  const totalClicks = sortedAnalytics.reduce((sum, item) => sum + item.clicks, 0);

  return (
    <div style={{ display: "flex", gap: "16px", height: "100%" }}>
      {/* Left 1/3 - Analytics Input */}
      <div style={{ flex: "1", display: "flex", flexDirection: "column" }}>
        <label 
          htmlFor="analytics-input" 
          style={{ 
            display: "block", 
            marginBottom: "8px", 
            fontSize: "12px", 
            fontWeight: "600",
            color: "var(--solid-black)"
          }}
        >
          Analytics Data (URL &lt;space/tab&gt; Click Count)
        </label>
        <textarea
          id="analytics-input"
          value={analyticsData}
          onChange={handleAnalyticsChange}
          placeholder="https://example.com/page1    150&#10;https://example.com/page2    75&#10;..."
          style={{
            width: "100%",
            height: "100vh",
            padding: "12px",
            border: "2px solid var(--solid-black)",
            borderRadius: "0px",
            fontFamily: "monospace",
            fontSize: "14px",
            resize: "none",
            backgroundColor: "var(--surface)",
            color: "var(--solid-black)",
            lineHeight: "1.5",
          }}
        />
        <button
          onClick={colorizeHtml}
          style={{
            marginTop: "12px",
            padding: "10px 16px",
            backgroundColor: "var(--brand-primary)",
            color: "var(--solid-black)",
            border: "2px solid var(--solid-black)",
            borderRadius: "0px",
            fontWeight: "600",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: "600",
          }}
        >
          Color the HTML
        </button>
      </div>

      {/* Right 2/3 - HTML Upload and Preview */}
      <div style={{ flex: "2", display: "flex", flexDirection: "column" }}>
        <div style={{ marginBottom: "12px" }}>
          <label 
            htmlFor="html-file-upload" 
            style={{ 
              display: "block", 
              marginBottom: "8px", 
              fontSize: "12px", 
              fontWeight: "600",
              color: "var(--solid-black)"
            }}
          >
            Upload HTML File
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              id="html-file-upload"
              ref={fileInputRef}
              type="file"
              accept=".html,text/html"
              onChange={handleFileUpload}
              style={{
                fontSize: "14px",
                padding: "6px",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                backgroundColor: "var(--surface)",
              }}
            />
            {uploadedHtml && (
              <button
                onClick={() => {
                  setUploadedHtml("");
                  setColoredHtml("");
                  setShowAnalytics(false);
                  if (fileInputRef.current) {
                    fileInputRef.current.value = "";
                  }
                }}
                style={{
                  padding: "6px 12px",
                  backgroundColor: "#f44336",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: "500",
                }}
              >
                Clear Upload
              </button>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: "12px", flex: "1", minHeight: "400px" }}>
          {/* Link Analytics */}
          <div 
            style={{ 
              flex: showAnalytics ? "2" : "1",
              border: "1px solid var(--border)", 
              borderRadius: "8px", 
              overflow: "auto", 
              backgroundColor: "var(--surface)",
            }}
          >
            {displayHtml ? (
              <iframe
                ref={iframeRef}
                title="Link Analytics"
                srcDoc={displayHtml}
                style={{
                  width: "100%",
                  border: "none",
                  display: "block",
                }}
                sandbox="allow-same-origin allow-scripts"
              />
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  height: "100%",
                  color: "var(--muted)",
                  fontSize: "14px",
                }}
              >
                Upload an HTML file or paste HTML content to preview
              </div>
            )}
          </div>

          {/* Analytics Sidebar */}
          {showAnalytics && sortedAnalytics.length > 0 && (
            <div 
              style={{ 
                flex: "1",
                border: "1px solid var(--border)", 
                borderRadius: "8px", 
                padding: "16px",
                backgroundColor: "var(--surface)",
                overflowY: "auto",
              }}
            >
              <h3 style={{ margin: "0 0 12px 0", fontSize: "16px", fontWeight: "600" }}>
                Click Analytics
              </h3>
              
              {/* Summary Stats */}
              <div style={{ marginBottom: "16px", paddingBottom: "16px", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: "12px", color: "var(--muted)", marginBottom: "4px" }}>
                  Total Links: {sortedAnalytics.length}
                </div>
                <div style={{ fontSize: "12px", color: "var(--muted)", marginBottom: "4px" }}>
                  Total Clicks: {totalClicks.toLocaleString()}
                </div>
                <div style={{ fontSize: "12px", color: "var(--muted)" }}>
                  Max Clicks: {maxClicks.toLocaleString()}
                </div>
              </div>

              {/* Color Legend */}
              <div style={{ marginBottom: "16px", paddingBottom: "16px", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: "12px", fontWeight: "600", marginBottom: "8px" }}>Intensity Scale</div>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div style={{ width: "20px", height: "20px", backgroundColor: getColorForClicks(maxClicks * 0.9, maxClicks), borderRadius: "3px", border: "1px solid var(--border)" }} />
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>High ({Math.round(maxClicks * 0.9).toLocaleString()}+)</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div style={{ width: "20px", height: "20px", backgroundColor: getColorForClicks(maxClicks * 0.5, maxClicks), borderRadius: "3px", border: "1px solid var(--border)" }} />
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>Medium ({Math.round(maxClicks * 0.5).toLocaleString()}+)</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div style={{ width: "20px", height: "20px", backgroundColor: getColorForClicks(maxClicks * 0.1, maxClicks), borderRadius: "3px", border: "1px solid var(--border)" }} />
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>Low ({Math.round(maxClicks * 0.1).toLocaleString()}+)</span>
                  </div>
                </div>
              </div>

              {/* URL List */}
              <div>
                <div style={{ fontSize: "12px", fontWeight: "600", marginBottom: "8px" }}>URLs by Click Count (click to jump)</div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "400px", overflowY: "auto" }}>
                  {sortedAnalytics.map((item, index) => (
                    <div
                      key={index}
                      onClick={() => scrollToLink(item.url)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "8px",
                        borderRadius: "4px",
                        backgroundColor: highlightedUrl === item.url 
                          ? "rgba(255, 107, 0, 0.15)" 
                          : (index % 2 === 0 ? "transparent" : "rgba(0,0,0,0.02)"),
                        cursor: "pointer",
                        transition: "background-color 0.2s ease, transform 0.1s ease",
                        border: highlightedUrl === item.url ? "1px solid #FF6B00" : "1px solid transparent",
                      }}
                      onMouseEnter={(e) => {
                        if (highlightedUrl !== item.url) {
                          e.currentTarget.style.backgroundColor = "rgba(46, 92, 255, 0.08)";
                          e.currentTarget.style.transform = "translateX(4px)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (highlightedUrl !== item.url) {
                          e.currentTarget.style.backgroundColor = index % 2 === 0 ? "transparent" : "rgba(0,0,0,0.02)";
                          e.currentTarget.style.transform = "translateX(0)";
                        }
                      }}
                    >
                      <div 
                        style={{ 
                          width: "16px", 
                          height: "16px", 
                          backgroundColor: getColorForClicks(item.clicks, maxClicks), 
                          borderRadius: "3px",
                          border: "1px solid var(--border)",
                          flexShrink: 0,
                        }} 
                      />
                      <div style={{ flex: "1", minWidth: 0 }}>
                        <div style={{ fontSize: "12px", fontWeight: "600", color: "var(--brand-dark)" }}>
                          {item.clicks.toLocaleString()} clicks
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--muted)", wordBreak: "break-all", marginTop: "2px" }}>
                          {item.url}
                        </div>
                      </div>
                      <div style={{ fontSize: "10px", color: "var(--brand-green)", flexShrink: 0 }}>→</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default HTMLPreviewView;

