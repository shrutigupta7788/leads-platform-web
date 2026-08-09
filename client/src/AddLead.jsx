import React, { useState } from "react";
import { createLead } from "./api";

const empty = { name: "", job_title: "", company: "", location: "", company_headcount: "", company_industry: "", company_type: "", email: "", phone: "" };

export default function AddLead({ onDone }) {
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...form };
    if (body.company_headcount) body.company_headcount = Number(body.company_headcount);
    else delete body.company_headcount;
    Object.keys(body).forEach((k) => { if (!body[k]) delete body[k]; });

    try {
      await createLead(body);
      setMsg({ type: "ok", text: "Lead added!" });
      setForm(empty);
      onDone();
    } catch (error) {
      setMsg({ type: "error", text: error.message });
    }
  };

  if (!open) return <button onClick={() => setOpen(true)} style={styles.btn}>+ Add Lead Manually</button>;

  return (
    <div style={styles.box}>
      <h3 style={{ margin: "0 0 12px" }}>Add Single Lead</h3>
      <form onSubmit={submit} style={styles.grid}>
        {[["name","Name *"],["job_title","Job Title"],["company","Company *"],["location","Location"],
          ["company_headcount","Headcount"],["company_industry","Industry"],["company_type","Company Type"],
          ["email","Email"],["phone","Phone"]].map(([k, label]) => (
          <div key={k}>
            <label style={styles.label}>{label}</label>
            <input style={styles.input} value={form[k]} onChange={set(k)} required={k==="name"||k==="company"} />
          </div>
        ))}
        <div style={{ gridColumn: "1/-1", display: "flex", gap: 10, alignItems: "center" }}>
          <button type="submit" style={styles.btn}>Save</button>
          <button type="button" onClick={() => { setOpen(false); setMsg(null); }} style={{ ...styles.btn, background: "#aaa" }}>Cancel</button>
          {msg && <span style={{ color: msg.type === "error" ? "red" : "green" }}>{msg.text}</span>}
        </div>
      </form>
    </div>
  );
}

const styles = {
  box: { background: "#f0f7ff", border: "1px solid #c0d8f0", borderRadius: 8, padding: "20px 24px", marginBottom: 24 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "10px 20px" },
  label: { display: "block", fontSize: 12, color: "#555", marginBottom: 3 },
  input: { width: "100%", padding: "6px 8px", borderRadius: 4, border: "1px solid #ccc", fontSize: 13, boxSizing: "border-box" },
  btn: { padding: "8px 18px", background: "#2563eb", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 14 },
};
