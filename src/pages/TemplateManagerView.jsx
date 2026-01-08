import React, { useEffect, useState, useMemo } from "react";
import { apiRoutes, API_BASE_URL } from "../config/api";

const TemplateManagerView = () => {
  const [assets, setAssets] = useState({ index_html: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");
  const [tokens, setTokens] = useState([]);

  const injectBaseHref = (html) => {
    if (!html) return "";
    const baseTag = `<base href="${API_BASE_URL}/template-assets/">`;
    if (html.includes("<base")) {
      return html.replace(/<base[^>]*>/i, baseTag);
    }
    if (html.includes("<head")) {
      return html.replace("<head>", `<head>${baseTag}`);
    }
    return `${baseTag}${html}`;
  };

  const fetchAssets = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(apiRoutes.templates.active);
      if (!res.ok) throw new Error("Failed to load template overview");
      const data = await res.json();
      const indexHtml = data.index_html || "";
      setAssets({
        index_html: indexHtml,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssets();
  }, []);

  const handleUpload = async (type, file) => {
    if (!file) return;
    if (type !== "index") {
      setUploadStatus("Only HTML template uploads are supported");
      setTimeout(() => setUploadStatus(""), 2000);
      return;
    }
    
    const formData = new FormData();
    formData.append("file", file);
    setUploadStatus("Uploading...");
    try {
      const endpoint = apiRoutes.templates.uploadIndexNew;

      const response = await fetch(endpoint, { method: "POST", body: formData });
      if (!response.ok) throw new Error("Upload failed");
      const data = await response.json();

      setAssets((prev) => ({ ...prev, index_html: data.html }));
      setTokens(data.tokens || []);
      fetchAssets();

      setUploadStatus("Upload complete");
    } catch (err) {
      setUploadStatus(err.message);
    } finally {
      setTimeout(() => setUploadStatus(""), 2000);
    }
  };

  const FileUploadButton = ({ type, accept, label, onUpload }) => {
    const fileInputRef = React.useRef(null);
    
    const handleClick = () => {
      fileInputRef.current?.click();
    };

    const handleChange = (e) => {
      const file = e.target.files?.[0];
      if (file) {
        onUpload(type, file);
        // Reset input so same file can be selected again
        e.target.value = "";
      }
    };

    return (
      <>
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          onChange={handleChange}
          style={{ display: "none" }}
        />
        <button
          type="button"
          className="upload-button"
          onClick={handleClick}
        >
          {label}
        </button>
      </>
    );
  };

  const previewHtml = useMemo(() => injectBaseHref(assets.index_html), [assets.index_html]);

  return (
    <section className="workspace workspace--full-width">
      <div className="workspace__column workspace__column--preview">
        <div className="panel">
          <p className="app-shell__eyebrow">Current Template</p>
          {loading ? (
            <p>Loading...</p>
          ) : (
            <>
              <div className="template-preview" dangerouslySetInnerHTML={{ __html: previewHtml }} />
              <FileUploadButton
                type="index"
                accept="text/html"
                label="Upload HTML Template"
                onUpload={handleUpload}
              />
              {tokens.length > 0 && (
                <div className="token-list">
                  <p className="app-shell__eyebrow">Detected Tokens</p>
                  <ul>
                    {tokens.map((token) => (
                      <li key={token.name}>
                        <strong>{token.name}</strong> - {token.description}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
        {error && <p className="gate__error">{error}</p>}
        {uploadStatus && <p>{uploadStatus}</p>}
      </div>
    </section>
  );
};

export default TemplateManagerView;
