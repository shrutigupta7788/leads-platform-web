import React, { useState } from "react";
import { pasteLeads } from "./api";

export default function PasteData({ onDone }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  // Always open
  const open = true;

  const submit = async () => {
    if (!text.trim()) return;

    setLoading(true);
    setStatus(null);

    try {
      const data = await pasteLeads(text);

      setStatus({
        ok: true,
        msg: `Added ${data.added} · ${data.skipped} duplicates · ${data.failed} failed`,
      });

      setText("");

      if (onDone) {
        onDone();
      }
    } catch (error) {
      setStatus({
        ok: false,
        msg: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="import-card import-card-open">

      {/* Header remains exactly visible */}
      <div className="import-toggle">

        <span>
          <strong>Import Markdown leads</strong> <br/>
          <small>Paste a table from Obsidian or another source</small>
        </span>

      </div>

      {/* Always open */}
      <div className="import-body">
        <textarea
          rows={7}
          placeholder="| Name | Job title | Company | Location | …"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />

        <div className="import-actions">
          <button
            onClick={submit}
            disabled={loading || !text.trim()}
            className="button button-primary"
          >
            {loading ? "Importing…" : "Import leads"}
          </button>

          <button
            onClick={() => {
              setText("");
              setStatus(null);
            }}
            className="button button-ghost"
          >
            Clear
          </button>

          {status && (
            <span
              className={status.ok ? "inline-success" : "inline-error"}
            >
              {status.msg}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}