import { useState } from "react";
import { ArrowRight, Camera, Check, Users } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { makeAvatar, pickFiles } from "@/lib/media";
import { createGroup, openChatWith } from "@/state/engine";
import { attempt } from "@/state/store";
import PanelHeader, { Row } from "./PanelHeader";
import PeoplePicker from "./PeoplePicker";

const fab = "self-center m-4 w-12 h-12 rounded-full bg-brand text-on-brand grid place-items-center shadow-lg disabled:opacity-40 shrink-0";

function NewGroup({ onBack, onDone }) {
  const [step, setStep] = useState("members");
  const [members, setMembers] = useState([]);
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState(null); // { blob, url }
  const [busy, setBusy] = useState(false);

  const choosePhoto = async () => {
    const [file] = await pickFiles({ accept: "image/*" });
    if (!file) return;
    const blob = await attempt(makeAvatar(file));
    if (blob) setPhoto({ blob, url: URL.createObjectURL(blob) });
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const ok = await attempt(createGroup({ name: name.trim(), members, avatar: photo?.blob }).then(() => true));
    setBusy(false);
    if (ok) onDone();
  };

  if (step === "members") {
    return (
      <>
        <PanelHeader title="Add group members" onBack={onBack} />
        <PeoplePicker picked={members} onChange={setMembers} />
        {members.length > 0 && <button type="button" aria-label="Next" onClick={() => setStep("details")} className={fab}><ArrowRight className="w-6 h-6" /></button>}
      </>
    );
  }
  return (
    <form onSubmit={submit} className="flex-1 flex flex-col">
      <PanelHeader title="New group" onBack={() => setStep("members")} />
      <button type="button" onClick={choosePhoto} aria-label="Add group photo" className="self-center mt-6 w-32 h-32 rounded-full overflow-hidden bg-field text-dim grid place-items-center text-xs">
        {photo ? <img src={photo.url} alt="" className="w-full h-full object-cover" /> : <span className="grid justify-items-center gap-2"><Camera className="w-7 h-7" />Add photo</span>}
      </button>
      <label className="px-6 pt-8 text-sm text-brand">
        Group name
        <input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className="mt-1 w-full py-2 bg-transparent border-b-2 border-line focus:border-brand outline-none text-ink text-base" />
      </label>
      <p className="px-6 pt-4 text-sm text-dim">{members.length + 1} members, including you</p>
      <button type="submit" aria-label="Create group" disabled={!name.trim() || busy} className={fab}><Check className="w-6 h-6" /></button>
    </form>
  );
}

export default function NewChatPanel({ onBack }) {
  const [group, setGroup] = useState(false);
  if (group) return <NewGroup onBack={() => setGroup(false)} onDone={onBack} />;
  return (
    <>
      <PanelHeader title="New chat" onBack={onBack} />
      <PeoplePicker includeSelf onPick={async (id) => (await attempt(openChatWith(id))) && onBack()}>
        <Row avatar={<span className="w-11 h-11 rounded-full bg-brand text-on-brand grid place-items-center"><Users className="w-5 h-5" /></span>} title="New group" onClick={() => setGroup(true)} />
        <h2 className="px-4 pt-3 pb-1 text-sm text-brand">Everyone on Chirp</h2>
      </PeoplePicker>
    </>
  );
}
