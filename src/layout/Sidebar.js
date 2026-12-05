import { NavLink, useLocation } from "react-router-dom";
import {
  Dashboard,
  People,
  Settings,
  Print,
  LockReset,
  AppRegistration,
  CardGiftcard,
  QrCodeScanner,
  EventOutlined,
  EventAvailableOutlined,
  PlaceOutlined,
  Tag,
} from "@mui/icons-material";
import { Box } from "@mui/material";
import { useSelector } from "react-redux";
import { formatEventDateTime } from "../common/eventDates";
import { apiActivation, method } from "../apiPath";
import useApiNew from "../hooks/useApi";
import keyNames from "../keyName";

const ACCENT = "#201751";

const sections = [
  {
    label: "Main",
    color: ACCENT,
    items: [
      { label: "Dashboard", link: "/app", icon: Dashboard, exact: true },
    ],
  },
  {
    label: "Management",
    color: "#6B4FC8",
    items: [
      { label: "Delegates", link: "/app/delegates", icon: People },
      { label: "Registrations", link: "/app/registrations", icon: AppRegistration },
    ],
  },
  {
    label: "Operations",
    color: "#6B4FC8",
    items: [
      { label: "Scan & Print", link: "/app/scan-print", icon: Print },
      { label: "Giveaway", link: "/app/giveaway", icon: CardGiftcard },
      { label: "Lead Capture", link: "/app/lead-capture", icon: QrCodeScanner },
      { label: "Settings", link: "/app/settings", icon: Settings },
    ],
  },
];

const NavItem = ({ label, link, icon: Icon, exact }) => {
  const location = useLocation();
  const isActive = exact
    ? location.pathname === link
    : location.pathname.startsWith(link);

  return (
    <NavLink to={link} style={{ textDecoration: "none" }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          px: "12px",
          py: "8px",
          mx: "0px",
          mr: "6px",
          borderRadius: "0 8px 8px 0",
          borderLeft: isActive
            ? "3px solid rgba(255,255,255,0.45)"
            : "3px solid transparent",
          background: isActive
            ? "linear-gradient(90deg, rgba(32,23,81,0.82), rgba(32,23,81,0.56))"
            : "transparent",
          cursor: "pointer",
          transition: "all 0.15s",
          "&:hover": !isActive
            ? {
                background: "rgba(32,23,81,0.1)",
                borderLeftColor: "rgba(32,23,81,0.35)",
              }
            : {},
        }}
      >
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: "8px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: isActive
              ? "rgba(255,255,255,0.18)"
              : "rgba(255,255,255,0.06)",
            border: isActive
              ? "1px solid rgba(255,255,255,0.28)"
              : "1px solid rgba(255,255,255,0.07)",
            color: isActive ? "#fff" : "#6A98B4",
            transition: "all 0.15s",
          }}
        >
          <Icon sx={{ fontSize: 14 }} />
        </Box>
        <Box
          component="span"
          sx={{
            fontSize: "13px",
            fontWeight: isActive ? 700 : 500,
            color: isActive ? "#fff" : "#9DC0D4",
            flex: 1,
            letterSpacing: "-0.15px",
            fontFamily: '"DM Sans", "Segoe UI", system-ui, sans-serif',
          }}
        >
          {label}
        </Box>
        {isActive && (
          <Box
            sx={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              flexShrink: 0,
              background: "rgba(255,255,255,0.9)",
              boxShadow: "0 0 7px rgba(255,255,255,0.7)",
            }}
          />
        )}
      </Box>
    </NavLink>
  );
};


const FONT = '"DM Sans", "Segoe UI", system-ui, sans-serif';

const initialsOf = (name) =>
  (name || "E")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

// Upcoming / Live / Ended from the event's start and end times
const statusOf = (start, end) => {
  if (!start) return null;
  const now = Date.now();
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : s + 24 * 60 * 60 * 1000;
  if (now < s) return { label: "Upcoming", color: "#60A5FA" };
  if (now < e) return { label: "Live", color: "#34D399" };
  return { label: "Ended", color: "#6B7280" };
};

// Small fixed-width caption before a value ("Start", "End")
const Label = ({ children }) => (
  <Box component="span" sx={{ display: "inline-block", width: 34, color: "#4E7891", fontWeight: 600 }}>
    {children}
  </Box>
);

const MetaRow = ({ icon: Icon, children, title, mono, wrap }) => (
  <Box
    title={title}
    sx={{
      display: "flex",
      alignItems: wrap ? "flex-start" : "center",
      gap: "8px",
      minWidth: 0,
      fontSize: mono ? "11px" : "11.5px",
      color: "#9DC0D4",
      fontFamily: mono ? "ui-monospace, Menlo, monospace" : FONT,
    }}
  >
    <Icon sx={{ fontSize: 14, color: "#4E7891", flexShrink: 0, mt: wrap ? "1px" : 0 }} />
    <Box
      component="span"
      sx={
        wrap
          ? { lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "break-word" }
          : { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }
      }
    >
      {children}
    </Box>
  </Box>
);

// The activated event, shown above the menu on every page
const EventCard = () => {
  const activationData = useSelector((s) => s.mainReducer.activationData);
  if (!activationData?.activated) return null;
  const event = activationData.event || {};
  const name = event.eventName || "Event";
  const start = formatEventDateTime(event.startDate, event.timeZone);
  const end = formatEventDateTime(event.endDate, event.timeZone);
  // Hall name and address: "Hall 3, Pragati Maidan, New Delhi"
  const venue = [event.venue, event.location].filter(Boolean).join(", ");
  const status = statusOf(event.startDate, event.endDate);
  // The short event code people know (as in ?eid=), else the database ID
  const code = event.eventUID || activationData.eventId;

  return (
    <Box
      sx={{
        mx: "10px",
        mt: "12px",
        mb: "10px",
        p: "12px",
        borderRadius: "12px",
        background: "rgba(255,255,255,0.035)",
        border: "1px solid rgba(255,255,255,0.08)",
        flexShrink: 0,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: "9px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(135deg, #6B4FC8, #201751)",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#fff",
            fontSize: "13px",
            fontWeight: 700,
            fontFamily: FONT,
            letterSpacing: "0.5px",
          }}
        >
          {initialsOf(name)}
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: "6px", mb: "2px" }}>
            <Box
              component="span"
              sx={{
                fontSize: "9.5px",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "#4E7891",
                fontFamily: FONT,
              }}
            >
              Event
            </Box>
            {status && (
              <Box
                component="span"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "9.5px",
                  fontWeight: 700,
                  color: status.color,
                  fontFamily: FONT,
                }}
              >
                <Box
                  component="span"
                  sx={{ width: 5, height: 5, borderRadius: "50%", background: status.color }}
                />
                {status.label}
              </Box>
            )}
          </Box>
          <Box
            title={name}
            sx={{
              fontSize: "13.5px",
              fontWeight: 700,
              color: "#fff",
              lineHeight: 1.25,
              fontFamily: FONT,
              letterSpacing: "-0.15px",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              wordBreak: "break-word",
            }}
          >
            {name}
          </Box>
        </Box>
      </Box>

      {(start || end || venue || code) && (
        <Box
          sx={{
            mt: "10px",
            pt: "10px",
            borderTop: "1px solid rgba(255,255,255,0.06)",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          {start && (
            <MetaRow icon={EventOutlined} title={`Starts ${start}`}>
              <Label>Start</Label>
              {start}
            </MetaRow>
          )}
          {end && (
            <MetaRow icon={EventAvailableOutlined} title={`Ends ${end}`}>
              <Label>End</Label>
              {end}
            </MetaRow>
          )}
          {venue && (
            <MetaRow icon={PlaceOutlined} title={venue} wrap>
              {venue}
            </MetaRow>
          )}
          {code && (
            <MetaRow icon={Tag} title={`Event ID: ${activationData.eventId}`} mono>
              {code}
            </MetaRow>
          )}
        </Box>
      )}
    </Box>
  );
};

const AdminSidebar = ({ open }) => {
  const hitApi = useApiNew();

  const handleReset = () => {
    hitApi(apiActivation, null, method.delete, keyNames.activationData, null);
  };

  return (
    <Box
      sx={{
        position: "fixed",
        top: 56,
        left: 0,
        width: 248,
        height: "calc(100% - 56px)",
        background: "#050A12",
        borderRight: "1px solid rgba(255,255,255,0.09)",
        display: "flex",
        flexDirection: "column",
        transform: open ? "translateX(0)" : "translateX(-100%)",
        transition: "transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)",
        zIndex: 1200,
        overflowY: "auto",
        overflowX: "hidden",
        "&::-webkit-scrollbar": { width: "5px" },
        "&::-webkit-scrollbar-track": { background: "#050A12" },
        "&::-webkit-scrollbar-thumb": { background: "#1A2D40", borderRadius: "4px" },
      }}
    >
      <EventCard />

      {/* Nav sections */}
      <Box sx={{ flex: 1, pt: 1, pb: "20px" }}>
        {sections.map((section) =>
          section.items.map((item) => (
            <NavItem key={item.link} {...item} />
          ))
        )}
      </Box>

      {/* Logout */}
      <Box
        onClick={handleReset}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          px: "12px",
          py: "10px",
          mx: "8px",
          mb: "12px",
          borderRadius: "10px",
          border: "1px solid rgba(239,68,68,0.2)",
          background: "rgba(239,68,68,0.07)",
          cursor: "pointer",
          transition: "all 0.15s",
          flexShrink: 0,
          "&:hover": {
            background: "rgba(239,68,68,0.14)",
            borderColor: "rgba(239,68,68,0.35)",
          },
        }}
      >
        <LockReset sx={{ fontSize: 16, color: "#F87171", flexShrink: 0 }} />
        <Box
          component="span"
          sx={{
            fontSize: "13px",
            fontWeight: 600,
            color: "#F87171",
            fontFamily: '"DM Sans", "Segoe UI", system-ui, sans-serif',
          }}
        >
          Logout
        </Box>
      </Box>

      {/* Bottom accent bar */}
      <Box
        sx={{
          height: 3,
          flexShrink: 0,
          background: `linear-gradient(90deg, #201751, #6B4FC8, #201751)`,
        }}
      />
    </Box>
  );
};

export default AdminSidebar;
