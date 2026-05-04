import { useState, useEffect } from "react";
import api from "./api/client";
import Notification, { useNotification } from "./components/Notification";
import Icon from "./components/Icon";
import DNSRecordsPanel from "./panels/DNSRecordsPanel";
import IPHealthPanel from "./panels/IPHealthPanel";
import IPToCountryPanel from "./panels/IPToCountryPanel";
import "./styles/main.css";

const TABS = [
  { id: "records", label: "Registros DNS", icon: "dns"   },
  { id: "health",  label: "IP Health",     icon: "heart" },
  { id: "geo",     label: "IP → País",     icon: "map"   },
];

export default function App() {
  const [tab, setTab]             = useState("records");
  const [apiStatus, setApiStatus] = useState("checking");
  const { notification, notify, closeNotification } = useNotification();

  useEffect(() => {
    api.get("/health")
      .then((r) => setApiStatus(r.status === "ok" ? "ok" : "error"))
      .catch(() => setApiStatus("error"));
  }, []);

  return (
    <>
      <Notification notification={notification} onClose={closeNotification} />

      <div className="app-wrapper">
        <nav className="sidebar">
          <div className="sidebar-logo">
            <div className="sidebar-logo-row">
              <div className="sidebar-logo-box">
                <Icon name="server" size={14} />
              </div>
              <div>
                <div className="sidebar-logo-dns">DNS</div>
                <div className="sidebar-logo-sub">Manager</div>
              </div>
            </div>
            <div className="sidebar-status">
              <div className={`sidebar-status-dot ${apiStatus}`} />
              <span className="sidebar-status-text">
                {apiStatus === "ok"       && "API conectada"}
                {apiStatus === "error"    && "API sin conexión"}
                {apiStatus === "checking" && "Conectando…"}
              </span>
            </div>
          </div>

          <div className="sidebar-nav">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`sidebar-nav-btn ${tab === t.id ? "active" : ""}`}
              >
                <Icon name={t.icon} size={14} />
                {t.label}
              </button>
            ))}
          </div>

          <div className="sidebar-footer">
            IC7602 · Redes
            <br />
            DNS P1 · 2026-I
          </div>
        </nav>

        <main className="main-content">
          <div className="page-header">
            <h1 className="page-title">
              {TABS.find((t) => t.id === tab)?.label}
            </h1>
            <div className="page-title-bar" />
          </div>

          {tab === "records" && <DNSRecordsPanel notify={notify} />}
          {tab === "health"  && <IPHealthPanel   notify={notify} />}
          {tab === "geo"     && <IPToCountryPanel notify={notify} />}
        </main>
      </div>
    </>
  );
}
