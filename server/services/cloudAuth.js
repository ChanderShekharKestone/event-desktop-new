/**
 * Sends the offline API access token (issued by /activation/verify, saved as "cloudToken")
 * with every request to CLOUD_BASE. The token only works for the activated event.
 *
 * A 401 with `reauth` means the token is missing, expired or no longer accepted: it is
 * dropped, and the next activation check sends the admin to the activation screen.
 */
const axios = require("axios");
const settings = require("../settings");
const { CLOUD_BASE } = require("../config");

const isCloud = (url) => typeof url === "string" && url.startsWith(CLOUD_BASE);

let installed = false;

function installCloudAuth() {
  if (installed) return;
  installed = true;

  axios.interceptors.request.use((config) => {
    const token = settings.get("cloudToken");
    if (token && isCloud(config.url)) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  axios.interceptors.response.use(undefined, (err) => {
    const res = err.response;
    if (res?.status === 401 && res.data?.reauth && isCloud(err.config?.url)) {
      console.warn("[cloudAuth] access token rejected — activate this PC again");
      settings.del("cloudToken");
    }
    return Promise.reject(err);
  });
}

module.exports = { installCloudAuth };
