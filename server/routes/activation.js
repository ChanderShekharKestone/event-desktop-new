const router = require("express").Router();
const crypto = require("crypto");
const axios = require("axios");

const { machineId } = require("node-machine-id");
const settings = require("../settings");
const { db } = require("../db");
const { CLOUD_BASE, CLOUD_HEADERS } = require("../config");
const { syncFromCloud } = require("../services/cloudSync");
const { clearSyncState } = require("../database/syncState");

async function getMachineId() {
  const rawId = await machineId(true); // true = raw (un-hashed) hardware ID
  return crypto
    .createHash("sha256")
    .update(rawId)
    .digest("hex")
    .substring(0, 12)
    .toUpperCase()
    .match(/.{1,4}/g)
    .join("-");
}

function saveEventId(eventId) {
  const exists = db
    .prepare(`SELECT 1 FROM app_settings WHERE key = 'eventId'`)
    .get();
  if (exists) {
    db.prepare(`UPDATE app_settings SET value = ? WHERE key = 'eventId'`).run(
      String(eventId),
    );
  } else {
    db.prepare(
      `INSERT INTO app_settings (key, value) VALUES ('eventId', ?)`,
    ).run(String(eventId));
  }
}

// Everything saved for the activated event. eventName / eventTimeZone are also
// refreshed by the lead capture pull.
const EVENT_KEYS = ["eventInfo", "eventName", "eventTimeZone"];

function clearActivation() {
  for (const k of ["activated", "eventId", "expiresAt", "customerId", "cloudToken", ...EVENT_KEYS]) settings.del(k);
}

// Event details from the cloud activation response (optional on older clouds)
function saveEventInfo(event) {
  for (const k of EVENT_KEYS) settings.del(k);
  if (!event || typeof event !== "object") return;
  const str = (v) => (typeof v === "string" ? v : "");
  const info = {
    eventName: str(event.eventName),
    timeZone: str(event.timeZone),
    startDate: event.startDate || null,
    endDate: event.endDate || null,
    venue: str(event.venue),
    location: str(event.location),
    eventType: str(event.eventType),
    eventUID: str(event.eventUID),
  };
  settings.set("eventInfo", info);
  if (info.eventName) settings.set("eventName", info.eventName);
  if (info.timeZone) settings.set("eventTimeZone", info.timeZone);
}

/** Saved event details; the name may only be known from the lead capture pull */
function getEventInfo() {
  const info = settings.get("eventInfo") || {};
  return {
    ...info,
    eventName: settings.get("eventName") || info.eventName || "",
    timeZone: settings.get("eventTimeZone") || info.timeZone || "",
  };
}

// GET /api/activation — check status
router.get("/", (_req, res) => {
  try {
    const activated = settings.get("activated") || false;
    if (!activated) {
      return res.json({ status: 200, data: { activated: false } });
    }

    const expiresAt = settings.get("expiresAt");
    const isExpired = !expiresAt || new Date(expiresAt) < new Date();

    if (isExpired) {
      clearActivation();
      return res.json({
        status: 200,
        data: { activated: false, reason: "expired" },
      });
    }

    // Activated before the cloud issued access tokens, or the token was rejected
    // (services/cloudAuth.js): the key has to be entered again. null = the cloud
    // didn't issue one at activation (older API), so nothing to send.
    if (settings.get("cloudToken") === undefined) {
      return res.json({
        status: 200,
        data: { activated: false, reason: "reactivate" },
      });
    }

    res.json({
      status: 200,
      data: {
        activated: true,
        eventId: settings.get("eventId"),
        expiresAt,
        event: getEventInfo(),
      },
    });
  } catch (err) {
    res.status(500).json({ status: 500, message: err.message });
  }
});

// POST /api/activation — activate with key, calls cloud API
router.post("/", async (req, res) => {
  try {
    const { activationKey } = req.body;
    if (!activationKey) {
      return res
        .status(400)
        .json({ status: 400, message: "activationKey is required" });
    }

    const machineId = await getMachineId();

    const cloudRes = await axios.post(
      `${CLOUD_BASE}/activation/verify`,
      { activationKey, machineId },
      { headers: CLOUD_HEADERS },
    );
    const { eventId, expiresAt, customerId, event, accessToken } = cloudRes.data.data;

    if (!customerId) {
      return res.status(400).json({ status: 400, message: "Activation failed: customerId missing in response" });
    }

    // If switching to a different event, clear old event's sync state
    const prevEventId = settings.get("eventId");
    if (prevEventId && prevEventId !== String(eventId)) {
      clearSyncState(prevEventId);
    }

    settings.set("activated", true);
    settings.set("eventId", String(eventId));
    settings.set("expiresAt", expiresAt);
    settings.set("customerId", String(customerId));
    // Sent with every cloud call (services/cloudAuth.js); only valid for this event
    settings.set("cloudToken", typeof accessToken === "string" && accessToken ? accessToken : null);
    saveEventInfo(event);
    saveEventId(eventId);
    // Re-enable the on-quit DB backup if it was turned off by Clean All Data
    delete process.env.APP_SKIP_QUIT_BACKUP;
    await syncFromCloud().catch(() => {});

    res.json({
      status: 200,
      message: "Activated successfully",
      data: { activated: true, eventId: String(eventId), expiresAt, event: getEventInfo() },
    });
  } catch (err) {
    const cloudMsg = err.response?.data?.message || err.message;
    const code = err.response?.status || 500;
    res.status(code).json({ status: code, message: cloudMsg });
  }
});

// DELETE /api/activation — reset activation
router.delete("/", (_req, res) => {
  const eventId = settings.get("eventId");
  if (eventId) clearSyncState(eventId);
  clearActivation();
  saveEventId("");
  res.json({ status: 200, message: "Activation reset", data: false });
});

// GET /api/machine-id
router.get("/machine-id", async (_req, res) => {
  try {
    res.json({ status: 200, message: "OK", data: await getMachineId() });
  } catch (err) {
    res.status(500).json({
      status: 500,
      message: "Failed to get machine ID",
      error: err.message,
      stack: err.stack,
      platform: process.platform,
      data: null,
    });
  }
});

module.exports = router;
