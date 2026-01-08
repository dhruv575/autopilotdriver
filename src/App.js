import React, { useCallback, useEffect, useState } from "react";
import "./App.css";
import { AppLayout, PasswordGate, RunScriptPrompt } from "./components";
import Home from "./pages/Home";
import TemplateManagerView from "./pages/TemplateManagerView";
import HTMLPreviewView from "./pages/HTMLPreviewView";
import { apiRoutes } from "./config/api";

const GATE_KEY = "polygrapher-unlocked";
const SCRIPT_KEY = "polygrapher-script-ran";
const INTRO_STORAGE_KEY = "polygrapher-newsletter-intro";
const OUTRO_STORAGE_KEY = "polygrapher-newsletter-outro";
const DUB_API_KEY_STORAGE_KEY = "polygrapher-dub-api-key";
const SUBSTACK_SID_STORAGE_KEY = "polygrapher-substack-sid";

function App() {
  const [unlocked, setUnlocked] = useState(false);
  const [scriptRan, setScriptRan] = useState(false);
  const [menuItems, setMenuItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  
  // Load intro and outro from localStorage on mount
  const [formState, setFormState] = useState(() => {
    const savedIntro = localStorage.getItem(INTRO_STORAGE_KEY) || "";
    const savedOutro = localStorage.getItem(OUTRO_STORAGE_KEY) || "";
    const savedDubApiKey = localStorage.getItem(DUB_API_KEY_STORAGE_KEY) || "";
    const savedSubstackSid = localStorage.getItem(SUBSTACK_SID_STORAGE_KEY) || "";
    return {
      intro: savedIntro,
      outro: savedOutro,
      dubApiKey: savedDubApiKey,
      substackSid: savedSubstackSid,
      topStoryHeadline: "",
      topStoryBody: "",
      topStoryLink: "",
      topStories: [{ headline: "", body: "", link: "" }],
    };
  });
  const [activeTab, setActiveTab] = useState("compose");
  const [templateHtml, setTemplateHtml] = useState("");
  const [templateError, setTemplateError] = useState("");

  useEffect(() => {
    const cached = localStorage.getItem(GATE_KEY);
    if (cached === "1") {
      setUnlocked(true);
    }
    const scriptCached = localStorage.getItem(SCRIPT_KEY);
    if (scriptCached === "1") {
      setScriptRan(true);
    }
  }, []);

  const fetchTemplate = useCallback(async () => {
    if (!scriptRan) {
      return;
    }
    try {
      setTemplateError("");
      const response = await fetch(apiRoutes.templates.active);
      if (!response.ok) {
        throw new Error("Failed to load template preview");
      }
      const data = await response.json();
      setTemplateHtml(data.index_html || "");
    } catch (err) {
      setTemplateError(err.message || "Unable to fetch template");
    }
  }, [scriptRan]);

  const handleUnlock = () => {
    localStorage.setItem(GATE_KEY, "1");
    setUnlocked(true);
  };

  const handleScriptComplete = (payload) => {
    localStorage.setItem(SCRIPT_KEY, "1");
    setScriptRan(true);
    setMenuItems(payload?.items || []);
    setTemplateHtml("");
  };

  const handleToggleSelection = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id]
    );
  };

  const handleFormChange = (name, value) => {
    setFormState((prev) => {
      const newState = {
        ...prev,
        [name]: value,
      };
      
      // Save to localStorage whenever they change
      if (name === "intro") {
        localStorage.setItem(INTRO_STORAGE_KEY, value || "");
      } else if (name === "outro") {
        localStorage.setItem(OUTRO_STORAGE_KEY, value || "");
      } else if (name === "dubApiKey") {
        localStorage.setItem(DUB_API_KEY_STORAGE_KEY, value || "");
      } else if (name === "substackSid") {
        localStorage.setItem(SUBSTACK_SID_STORAGE_KEY, value || "");
      }
      
      return newState;
    });
  };

  const handleRefresh = () => {
    setScriptRan(false);
    localStorage.removeItem(SCRIPT_KEY);
    setSelectedIds([]);
    setTemplateHtml("");
  };

  useEffect(() => {
    if (scriptRan && activeTab === "compose") {
      fetchTemplate();
    }
  }, [scriptRan, activeTab, fetchTemplate]);


  const tabs = [
    { value: "compose", label: "Generating Newsletter" },
    { value: "templates", label: "Template Management" },
    { value: "preview", label: "Link Analytics" },
  ];

  let content;
  if (!unlocked) {
    content = <PasswordGate onUnlock={handleUnlock} />;
  } else if (activeTab === "preview") {
    content = <HTMLPreviewView />;
  } else if (activeTab === "templates") {
    content = <TemplateManagerView />;
  } else if (!scriptRan) {
    content = <RunScriptPrompt onComplete={handleScriptComplete} />;
  } else {
    content = (
      <Home
        menuItems={menuItems}
        selections={selectedIds}
        onToggleSelection={handleToggleSelection}
        formState={formState}
        onFormChange={handleFormChange}
        templateHtml={templateHtml}
        templateError={templateError}
        onRefreshTemplate={fetchTemplate}
      />
    );
  }

  return (
    <AppLayout
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      rightActions={
        unlocked && scriptRan && activeTab === "compose" ? (
          <button className="rerun-button" type="button" onClick={handleRefresh}>
            Refresh Data
          </button>
        ) : null
      }
    >
      {content}
    </AppLayout>
  );
}

export default App;
