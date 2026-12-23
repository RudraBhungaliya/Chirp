import { useState } from "react";
import { Camera, LogOut } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { confirm } from "@/components/common/confirm";
import Menu from "@/components/common/Menu";
import { Button } from "@/components/common/Modal";
import { makeAvatar, pickFiles } from "@/lib/media";
import { removeAvatar, setAvatar, setBlocked, updatePrivacy, updateProfile } from "@/state/engine";
import { askNotificationPermission } from "@/state/notify";
import { setPrefs, usePrefs } from "@/state/preferences";
import { attempt, toast, useMe, useStore } from "@/state/store";
import PanelHeader, { Row, Switch } from "./PanelHeader";

const Section = ({ title, children }) => (
  <section className="border-t border-line py-2">
    <h2 className="px-5 py-2 text-sm text-brand">{title}</h2>
    {children}
  </section>
);

function Profile() {
  const me = useMe();
  const [form, setForm] = useState({ displayName: me.displayName, userName: me.userName || "", bio: me.bio || "" });
  const [busy, setBusy] = useState(false);
  const dirty = ["displayName", "userName", "bio"].some((k) => form[k].trim() !== (me[k] || ""));
  const field = (key, label, max, props) => (
    <label className="block text-xs text-dim">
      {label}
      <input value={form[key]} maxLength={max} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="block w-full mt-0.5 py-1.5 bg-transparent border-b border-line focus:border-brand outline-none text-ink text-[15px]" {...props} />
    </label>
  );
  const changePhoto = async () => {
    const [file] = await pickFiles({ accept: "image/*" });
    if (!file) return;
    setBusy(true);
    await attempt(makeAvatar(file).then(setAvatar));
    setBusy(false);
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (await attempt(updateProfile(form).then(() => true))) toast("Profile saved");
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="px-5 pb-5">
      <div className="flex justify-center py-4">
        <Menu
          align="center"
          trigger={
            <button type="button" aria-label="Change profile photo" disabled={busy} className="relative rounded-full">
              <Avatar src={me.avatar} name={me.displayName} size={112} />
              <span className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-brand text-on-brand grid place-items-center"><Camera className="w-4 h-4" /></span>
            </button>
          }
          items={[
            { label: "Upload photo", onSelect: changePhoto },
            me.avatar && { label: "Remove photo", danger: true, onSelect: () => attempt(removeAvatar()) },
          ]}
        />
      </div>
      <div className="space-y-4">
        {field("displayName", "Name", 50, { required: true })}
        {field("userName", "Username", 30, { required: true, autoCapitalize: "none", spellCheck: false })}
        {field("bio", "About", 160)}
      </div>
      {dirty && <Button type="submit" disabled={busy} className="mt-4 w-full">Save profile</Button>}
    </form>
  );
}

export default function SettingsPanel({ onSignOut }) {
  const me = useMe();
  const users = useStore((s) => s.users);
  const prefs = usePrefs();

  const setNotifications = async (on) => {
    if (on) {
      const permission = await askNotificationPermission();
      if (permission !== "granted") {
        toast(permission === "unsupported" ? "This browser has no notifications" : "Allow notifications for this site in your browser settings", "error");
        return;
      }
    }
    setPrefs({ notifications: on });
  };

  return (
    <>
      <PanelHeader title="Settings" />
      <div className="flex-1 overflow-y-auto scroll-slim">
        <Profile />
        <Section title="Privacy">
          <Switch label="Show when I'm online" hint="Includes your last seen time" checked={me.privacy.lastSeen !== "nobody"} onChange={(on) => attempt(updatePrivacy({ lastSeen: on ? "everyone" : "nobody" }))} />
          <Switch label="Read receipts" hint="If off, you won't see others' either. Groups always show them." checked={me.privacy.readReceipts !== false} onChange={(on) => attempt(updatePrivacy({ readReceipts: on }))} />
          {me.blocked.length > 0 && <h3 className="px-5 pt-3 text-xs text-dim">Blocked contacts</h3>}
          {me.blocked.map((id) => (
            <Row key={id} avatar={<Avatar src={users[id]?.avatar} size={36} />} title={users[id]?.displayName || "Someone"} onClick={() => attempt(setBlocked(id, false))} end={<span className="text-sm text-brand">Unblock</span>} />
          ))}
        </Section>
        <Section title="Notifications">
          <Switch label="Desktop notifications" checked={prefs.notifications && globalThis.Notification?.permission === "granted"} onChange={setNotifications} />
          <Switch label="Message sounds" checked={prefs.sounds} onChange={(sounds) => setPrefs({ sounds })} />
        </Section>
        <Section title="App">
          <Switch label="Dark theme" checked={prefs.theme === "dark"} onChange={(on) => setPrefs({ theme: on ? "dark" : "light" })} />
          <Switch label="Enter sends the message" hint="If off, use Ctrl or ⌘ with Enter" checked={prefs.enterSends} onChange={(enterSends) => setPrefs({ enterSends })} />
          <Switch label="Chirpy the helper bird" checked={prefs.chirpy} onChange={(chirpy) => setPrefs({ chirpy })} />
        </Section>
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={() => confirm({ title: "Sign out?", body: "Messages saved on this device are removed. They stay in your account.", actions: [{ label: "Sign out", danger: true, run: onSignOut }] })}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-danger text-sm hover:bg-bar"
          >
            <LogOut className="w-5 h-5" /> Sign out
          </button>
        </div>
      </div>
    </>
  );
}
