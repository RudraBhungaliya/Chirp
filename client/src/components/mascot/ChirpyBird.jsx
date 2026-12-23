import "./chirpy.css";

export default function ChirpyBird({ chirping = false, asleep = false, size = 72 }) {
  const mood = `${chirping ? "is-chirping" : ""} ${asleep ? "is-asleep" : ""}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`chirpy ${mood}`} aria-hidden="true">
      <g className="chirpy-notes" fill="#00A884">
        <path d="M80 24v-12l9-2v11a3.4 3.4 0 1 1-2-3v-5l-5 1v10a3.4 3.4 0 1 1-2-3z" />
        <circle cx="93" cy="32" r="2" />
      </g>
      <g className="chirpy-body">
        <g stroke="#E8842C" strokeWidth="3" strokeLinecap="round" fill="none">
          <path d="M41 86v8m-5 1 5-3 5 3M58 86v8m-5 1 5-3 5 3" />
        </g>
        <path d="M17 62 5 53q-1 13 11 19z" fill="#E5A91B" />
        <path d="M46 17q-3-10 5-13-1 6 3 7 3-4 7-3-6 3-6 10z" fill="#F4BE2A" />
        <ellipse cx="50" cy="53" rx="36" ry="37" fill="#FFD447" />
        <ellipse cx="54" cy="67" rx="21" ry="20" fill="#FFF0B8" />
        <path className="chirpy-wing" d="M19 51q17-5 21 12-3 14-15 13-10-9-6-25z" fill="#F4BE2A" />
        <g className="chirpy-eyes" fill="#1F2C33">
          <circle cx="44" cy="40" r="5" />
          <circle cx="69" cy="40" r="5" />
          <circle cx="45.8" cy="38.2" r="1.7" fill="#fff" />
          <circle cx="70.8" cy="38.2" r="1.7" fill="#fff" />
        </g>
        <g className="chirpy-closed" stroke="#1F2C33" strokeWidth="2.5" strokeLinecap="round" fill="none">
          <path d="M39 41q5 4 10 0M64 41q5 4 10 0" />
        </g>
        <g fill="#FF9E7A" opacity=".7">
          <ellipse cx="36" cy="50" rx="4.5" ry="2.8" />
          <ellipse cx="77" cy="50" rx="4.5" ry="2.8" />
        </g>
        <path className="chirpy-beak-low" d="M51 50h12l-6 8z" fill="#D06F1C" />
        <path d="M49 49q8-8 16 0l-8 5z" fill="#F28C2E" />
      </g>
    </svg>
  );
}
