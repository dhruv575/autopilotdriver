export const API_BASE_URL =
  process.env.REACT_APP_API_BASE_URL || "https://droov-kalshifier.hf.space";

export const GATE_PASSWORD =
  process.env.REACT_APP_GATE_PASSWORD || "AshKetchum";

export const apiRoutes = {
  templates: {
    validate: `${API_BASE_URL}/api/templates/validate`,
    install: `${API_BASE_URL}/api/templates/install`,
    active: `${API_BASE_URL}/api/templates/active`,
    header: `${API_BASE_URL}/api/templates/header`,
    uploadFont: `${API_BASE_URL}/api/templates/upload/font`,
    uploadImage: `${API_BASE_URL}/api/templates/upload/image`,
    uploadCss: `${API_BASE_URL}/api/templates/upload/css`,
    uploadIndexNew: `${API_BASE_URL}/api/templates/upload/index-new`,
    templateifyNew: `${API_BASE_URL}/api/templates/templateify-new`,
    downloadEmail: `${API_BASE_URL}/api/templates/download-email`,
    downloadEmailNew: `${API_BASE_URL}/api/templates/download-email-new`,
    postProcess: `${API_BASE_URL}/api/templates/post-process`,
  },
  substack: {
    postNote: `${API_BASE_URL}/api/substack/post-note`,
  },
  menuData: {
    fetch: `${API_BASE_URL}/api/menu-data/fetch`,
  },
};

