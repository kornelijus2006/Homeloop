import { useEffect, useState } from "react";
import type { Snapshot } from "./lib/backend";
import { backend } from "./lib/config";
import { takeGoogleError } from "./lib/oauth";
import type { Member, Role } from "./lib/types";
import { hhmm } from "./lib/format";
import { Avatar } from "./ui";
import { GoogleMark } from "./Welcome";

const COLORS = [
  "#e4572e",
  "#2f5fd0",
  "#7a4fb8",
  "#d63c78",
  "#12907c",
  "#d98a00",
  "#3d7a2a",
  "#a1503a",
];

interface Props {
  snap: Snapshot;
  me: Member;
  now: number;
  onSwitchMe: () => void;
  onLeave: () => void;
}

export function Family({ snap, me, now, onSwitchMe, onLeave }: Props) {
  const [msg, setMsg] = useState<string | null>(null);
  const adults = snap.members.filter((m) => m.role === "parent");
  const kids = snap.members.filter((m) => m.role === "child");
  const link = `${location.origin}${location.pathname}?kodas=${snap.family.code}`;
  const offset = snap.family.clock_offset_min;

  async function share() {
    const text = `Prisijunk prie mūsų šeimos Homeloop programėlėje. Kodas: ${snap.family.code}`;
    try {
      if (navigator.share)
        await navigator.share({ title: "Homeloop", text, url: link });
      else {
        await navigator.clipboard.writeText(`${text}\n${link}`);
        setMsg("Nuoroda nukopijuota.");
      }
    } catch {
      /* user closed the share sheet */
    }
  }

  async function notifications() {
    if (!("Notification" in window))
      return setMsg("Ši naršyklė pranešimų nepalaiko.");
    const r = await Notification.requestPermission();
    setMsg(r === "granted" ? "Pranešimai įjungti." : "Pranešimai neįjungti.");
  }

  return (
    <>
      <h2 className="screen">Šeima</h2>

      <div className="panel">
        <b>Pakvieskite šeimą</b>
        <div className="code" aria-label="Šeimos kodas">
          {snap.family.code}
        </div>
        <button className="btn wide" onClick={share}>
          Siųsti kvietimą
        </button>
      </div>

      <h3 className="group">Suaugę</h3>
      {adults.map((m) => (
        <div className="member" key={m.id}>
          <Avatar m={m} />
          <span className="name">
            <b>{m.name}</b>
            {m.id === me.id && <span className="muted"> (tu)</span>}
            <br />
            <span className="muted small">
              gali paimti vaikus · {m.points} tšk.
            </span>
          </span>
        </div>
      ))}

      <h3 className="group">Vaikai</h3>
      {kids.map((m) => (
        <div className="member" key={m.id}>
          <Avatar m={m} />
          <span className="name">
            <b>{m.name}</b>
            {m.id === me.id && <span className="muted"> (tu)</span>}
            <br />
            <span className="muted small">{m.points} tšk.</span>
          </span>
        </div>
      ))}
      <p className="muted small">
        Kiekvieno šeimos nario vieta rodoma skiltyje „Kur visi“, kol jo telefone
        atidarytas Homeloop. Ją mato tik ši šeima.
      </p>
      <AddMember familyId={snap.family.id} used={snap.members.length} />

      {backend.kind === "local" && (
        <>
          <h3 className="group">Laiko prasukimas (tik testams)</h3>
          <div className="panel">
            <p style={{ marginTop: 0 }} className="small">
              Prasukite laiką visiems šeimos telefonams, kad nereikėtų laukti
              valandos. Dabar: <b>{hhmm(now)}</b>
              {offset !== 0 && ` (+${offset} min.)`}
            </p>
            <div className="row">
              <button
                className="btn quiet sm"
                onClick={() =>
                  backend.setClockOffset(snap.family.id, offset + 10)
                }
              >
                +10 min.
              </button>
              <button
                className="btn quiet sm"
                onClick={() =>
                  backend.setClockOffset(snap.family.id, offset + 30)
                }
              >
                +30 min.
              </button>
              <button
                className="btn quiet sm"
                disabled={offset === 0}
                onClick={() => backend.setClockOffset(snap.family.id, 0)}
              >
                Tikras laikas
              </button>
            </div>
          </div>
        </>
      )}

      <h3 className="group">Paskyra</h3>
      <Account />

      <h3 className="group">Šis telefonas</h3>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn quiet" onClick={notifications}>
          Įjungti pranešimus
        </button>
        <button className="btn quiet" onClick={onSwitchMe}>
          Aš ne {me.name}
        </button>
      </div>
      <button
        className="btn danger wide"
        style={{ marginTop: 8 }}
        onClick={onLeave}
      >
        Atsijungti nuo šeimos
      </button>
      {msg && (
        <p className="muted" role="status">
          {msg}
        </p>
      )}
    </>
  );
}

function AddMember({ familyId, used }: { familyId: string; used: number }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("child");
  if (!open)
    return (
      <button className="btn quiet wide" onClick={() => setOpen(true)}>
        Pridėti šeimos narį
      </button>
    );
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await backend.addMembers(familyId, [
          { name: name.trim(), role, color: COLORS[used % COLORS.length] },
        ]);
        setName("");
        setOpen(false);
      }}
    >
      <label className="field">
        Vardas
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
        />
      </label>
      <label className="field">
        Kas tai?
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="child">Vaikas</option>
          <option value="parent">Suaugęs (gali paimti)</option>
        </select>
      </label>
      <div className="row">
        <button
          type="button"
          className="btn quiet"
          onClick={() => setOpen(false)}
        >
          Atšaukti
        </button>
        <button className="btn">Pridėti</button>
      </div>
    </form>
  );
}

function Account() {
  const [acc, setAcc] = useState<{
    email: string | null;
    anonymous: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(() => takeGoogleError());
  useEffect(() => {
    backend
      .account()
      .then(setAcc)
      .catch(() => setAcc(null));
  }, []);
  if (backend.kind === "local")
    return <p className="muted small">Bandomajame režime paskyrų nėra.</p>;
  if (!acc) return null;
  if (!acc.anonymous && acc.email) {
    return (
      <div className="panel account">
        <p style={{ margin: 0 }}>
          Prisijungta su Google: <b>{acc.email}</b>
        </p>
        <p className="muted small">
          Pametus ar pakeitus telefoną, tiesiog prisijunk su Google, ir šeima
          bus vietoje.
        </p>
        <button
          className="btn quiet wide"
          onClick={async () => {
            await backend.signOut();
            location.reload();
          }}
        >
          Atsijungti
        </button>
      </div>
    );
  }
  return (
    <div className="panel account">
      <p style={{ marginTop: 0 }}>
        Dabar šeima išsaugota tik šiame telefone. Prisijunk su Google, kad
        pametus ar pakeitus telefoną šeimos neprarastum.
      </p>
      <button
        className="btn google wide"
        onClick={() =>
          backend
            .signInWithGoogle()
            .catch((e) => setError(e instanceof Error ? e.message : String(e)))
        }
      >
        <GoogleMark /> Prisijungti su Google
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
