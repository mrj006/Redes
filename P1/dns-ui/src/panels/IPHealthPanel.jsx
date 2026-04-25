import { useState } from "react";
import api from "../api/client";
import { Input, Btn } from "../components/FormFields";

const IPHealthPanel = ({ toast }) => {
  const [ip, setIp]         = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const lookup = async () => {
    if (!ip.trim()) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/ip_health?ip=${encodeURIComponent(ip.trim())}`);
      setResult(res);
    } catch {
      toast("Error consultando IP", "error");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const isHealthy = result?.healthy;

  return (
    <div>
      <p style={{ margin: "0 0 20px", fontFamily: "monospace", fontSize: 13, color: "#666" }}>
        Consultá el estado de salud de cualquier IP registrada.
      </p>

      <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
        <Input
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="10.0.0.1"
          onKeyDown={(e) => e.key === "Enter" && lookup()}
          style={{ maxWidth: 240 }}
        />
        <Btn variant="primary" onClick={lookup} disabled={loading || !ip.trim()}>
          {loading ? "…" : "Consultar"}
        </Btn>
      </div>

      {result && (
        <div className={`health-card ${isHealthy ? "ok" : "bad"}`}>
          {/* Estado general */}
          <div className="health-status-row">
            <div className={`health-dot ${isHealthy ? "ok" : "bad"}`} />
            <span className={`health-status-label ${isHealthy ? "ok" : "bad"}`}>
              {isHealthy ? "Healthy" : "Unhealthy"}
            </span>
            <span className="health-ip">{ip}</span>
          </div>

          {/* Votos por checker */}
          {result.votes && Object.keys(result.votes).length > 0 && (
            <div>
              <p className="health-votes-title">Votos por Checker</p>
              {Object.entries(result.votes).map(([checker, vote]) => (
                <div key={checker} className="health-vote-row">
                  <div className={`health-vote-dot ${vote ? "ok" : "bad"}`} />
                  <span className="health-checker-name">{checker}</span>
                  {result.latency_ms?.[checker] !== undefined && (
                    <span className="health-latency">{result.latency_ms[checker]}ms</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Timestamp */}
          {result.last_checked && (
            <p className="health-timestamp">
              Último check: {new Date(result.last_checked).toLocaleString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default IPHealthPanel;
