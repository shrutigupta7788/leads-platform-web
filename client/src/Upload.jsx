import React, { useState } from "react";
import { uploadLeads } from "./api";

export default function Upload({ onDone }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setLoading(true);
    setStatus(null);
    try {
      const data = await uploadLeads(file);
      setStatus({ type: "success", msg: `Added: ${data.added} | Duplicates: ${data.skipped} | Failed: ${data.failed}` });
      onDone();
    } catch (error) {
      setStatus({ type: "error", msg: error.message });
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  return (
    <div style={styles.box}>
      <h2 style={{ margin: "0 0 12px" }}>Upload Leads</h2>
      <p style={{ margin: "0 0 12px", color: "#555", fontSize: 13 }}>
        Supports <b>JSON</b>, <b>CSV</b>, or <b>Markdown (.md)</b> file. Duplicates (same name + company) are auto-skipped.
      </p>
      <input type="file" accept=".json,.csv,.md,.markdown" onChange={handleFile} disabled={loading} />
      {loading && <p style={{ color: "#888", marginTop: 8 }}>Uploading...</p>}
      {status && (
        <p style={{ marginTop: 10, color: status.type === "error" ? "red" : "green", fontWeight: 500 }}>
          {status.msg}
        </p>
      )}
    </div>
  );
}

const styles = {
  box: {
    background: "#f9f9f9",
    border: "1px solid #ddd",
    borderRadius: 8,
    padding: "20px 24px",
    marginBottom: 24,
  },
};
