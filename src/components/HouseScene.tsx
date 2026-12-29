import { useEffect, useId, useState } from "react";
import { HOUSE_DAYS } from "../logic/house";

type Props = {
  adults: number;
  children: number;
  pets: boolean;
  /** "hem" = the user has not chosen a housing type yet. */
  home: "lägenhet" | "hus" | "hem";
  /** Days of water and food to draw. undefined = not filled in (drawn with a question mark). */
  water: number | undefined;
  food: number | undefined;
  warm: boolean;
  light: boolean;
  blackout: boolean;
  /** The blackout is an exercise, not the week without power. */
  practising?: boolean;
  /** Time for an exercise: the ceiling lamp blinks softly and then stays marked. Ignored in the dark. */
  reminder?: boolean;
  /** Mouse and touch shortcut. The accessible way is the button under the drawing. */
  onLampClick?: () => void;
};

const MAX_FIGURES = 4;
const SLOTS = Array.from({ length: HOUSE_DAYS }, (_, i) => i);
const FADE = "transition-opacity duration-700 motion-reduce:transition-none";
const OUTLINE = "#4a3b32";

const ADULT_COLORS = ["#c8674a", "#3f7a78", "#d29a3a", "#6f6488"];
const CHILD_COLORS = ["#5b86b5", "#b8577a", "#6b977a", "#d9804f"];
const SKIN = ["#f0c4a0", "#c98d66", "#e6ac84", "#9a6648"];
const HAIR = ["#3b2a20", "#1f1a18", "#a5642f", "#d8b36a"];

function supplyLabel(days: number | undefined, unit: string): string {
  return days === undefined ? `${unit} ej ifyllt` : `${days} av ${HOUSE_DAYS} ${unit}`;
}

function sceneLabel({ adults, children, pets, home, water, food, warm, light, blackout, practising, reminder }: Props): string {
  return [
    `Teckning av ${home === "lägenhet" ? "en lägenhet" : `ett ${home}`} i genomskärning.`,
    practising ? "Övning: strömmen är släckt på låtsas." : blackout ? "Strömmen är släckt." : "Strömmen är på.",
    ...(reminder && !blackout ? ["Taklampan påminner om att det är dags för en kort övning."] : []),
    `I köket: ${supplyLabel(water, "vattendunkar")} och ${supplyLabel(food, "matkonserver")}.`,
    `I vardagsrummet: ${adults} ${adults === 1 ? "vuxen" : "vuxna"}, ${children} barn${pets ? " och husdjur" : ""}.`,
    warm ? "Filtar är framme." : "Filtar: inte avbockat än.",
    light ? "Ficklampa och powerbank är framme." : "Ficklampa och powerbank: inte avbockat än.",
  ].join(" ");
}

/** A hand-drawn cutaway of the home. The illustration keeps its own colours in both themes. */
export default function HouseScene(props: Props) {
  const { adults, children, pets, home, water, food, warm, light, blackout, reminder, onLampClick } = props;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const night = blackout ? 1 : 0;

  return (
    <svg viewBox="0 0 360 260" role="img" aria-label={sceneLabel(props)} className="block h-auto w-full rounded-xl">
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9d3e8" />
          <stop offset="1" stopColor="#eaf4ee" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.9" />
          <stop offset="0.55" stopColor="#ffb84d" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ffb84d" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${uid}-rooms`}>
          <rect x="24" y="92" width="312" height="140" />
        </clipPath>
      </defs>

      <Sky uid={uid} night={night} />
      {home === "lägenhet" ? <FlatBlock night={night} /> : <GableRoof />}
      <Rooms />
      <Kitchen water={water} food={food} />
      <LivingRoom adults={adults} children={children} pets={pets} warm={warm} light={light} blackout={blackout} />

      {/* Night falls over the rooms; the torch then lights up what is near it. */}
      <rect x="24" y="92" width="312" height="140" fill="#0d1630" className={FADE} opacity={night * 0.52} />
      {light && (
        <g clipPath={`url(#${uid}-rooms)`} className={FADE} opacity={night}>
          <ellipse cx="315" cy="196" rx="190" ry="130" fill={`url(#${uid}-glow)`} />
          <circle cx="315.5" cy="187" r="4.5" fill="#fff3c4" />
        </g>
      )}
      {reminder && !blackout && <LampReminder uid={uid} onClick={onLampClick} />}
    </svg>
  );
}

/** The lamp blinks once per visit to the app (module scope, so a reload is a new visit). */
let hasBlinked = false;

/** A warm glow round the ceiling lamp and a small "ÖVA" sign, so that it never looks like an alarm. */
function LampReminder({ uid, onClick }: { uid: string; onClick?: () => void }) {
  const [blink] = useState(() => !hasBlinked);
  useEffect(() => {
    hasBlinked = true;
  }, []);

  return (
    <g onClick={onClick} className={onClick ? "cursor-pointer" : undefined}>
      <g className={blink ? "lamp-blink" : undefined}>
        <circle cx="254" cy="117" r="30" fill={`url(#${uid}-glow)`} />
        <ellipse cx="254" cy="117" rx="7" ry="4" fill="#ffd34d" stroke="#b86e1c" strokeWidth="1.4" />
      </g>
      <rect x="260" y="93" width="23" height="13" rx="6.5" fill="#fff8e6" stroke="#b86e1c" strokeWidth="1.4" />
      {/* "ÖVA" as strokes: <text> in the drawing is only used for unknown amounts and the +N sign. */}
      <g fill="none" stroke={OUTLINE} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="265.5" cy="101" rx="2.2" ry="2.8" />
        <path d="M264.5 96h.1M266.5 96h.1M269.5 98l2 6 2-6M275 104l2.5-6 2.5 6M276 102h3" />
      </g>
      {/* A larger area to hit with a finger */}
      <rect x="230" y="92" width="54" height="46" fill="transparent" />
    </g>
  );
}

function Sky({ uid, night }: { uid: string; night: number }) {
  return (
    <>
      <rect width="360" height="260" fill={`url(#${uid}-sky)`} />
      <circle cx="326" cy="30" r="14" fill="#ffd66b" className={FADE} opacity={1 - night} />
      <g className={FADE} opacity={night}>
        <rect width="360" height="260" fill="#152143" />
        <path d="M330 18a14 14 0 1 0 8 24 12 12 0 0 1-8-24z" fill="#f4ecc8" />
        {[[22, 24], [58, 52], [96, 16], [268, 20], [296, 54], [14, 74], [350, 68]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="#fff" />
        ))}
      </g>
      <path d="M0 232q90-8 180 0t180 0v28H0z" fill={night ? "#26402f" : "#8fb67a"} />
      <rect y="244" width="360" height="16" fill={night ? "#1d3125" : "#769c64"} />
    </>
  );
}

function GableRoof() {
  return (
    <g stroke={OUTLINE} strokeWidth="2" strokeLinejoin="round">
      <rect x="276" y="30" width="22" height="42" fill="#a5583f" />
      <rect x="272" y="26" width="30" height="7" fill="#7d4232" />
      <path d="M8 90 180 12l172 78z" fill="#b5604a" />
      <path d="M40 90 180 27l140 63z" fill="#efd9b4" />
      <circle cx="180" cy="62" r="13" fill="#bfe0ee" />
      <path d="M180 49v26M167 62h26" fill="none" />
    </g>
  );
}

/** An apartment block: the neighbours above, our flat cut open at the bottom. */
function FlatBlock({ night }: { night: number }) {
  return (
    <g stroke={OUTLINE} strokeWidth="2">
      <rect x="18" y="16" width="324" height="76" fill="#d9b48f" />
      <rect x="12" y="10" width="336" height="9" rx="2" fill="#6d5a50" />
      {[30, 62].map((y) =>
        [36, 92, 148, 204, 260].map((x, i) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y - 4} width="34" height="24" rx="2" fill={night ? "#2b3552" : "#bfe0ee"} />
            <path d={`M${x + 17} ${y - 4}v24`} />
            {!night && (i + y) % 3 === 0 && <rect x={x + 3} y={y - 1} width="9" height="18" fill="#e8a06c" stroke="none" />}
            <rect x={x - 2} y={y + 20} width="38" height="3" fill="#f3e6d3" stroke="none" />
          </g>
        )),
      )}
    </g>
  );
}

function Rooms() {
  return (
    <g stroke={OUTLINE} strokeWidth="2">
      <rect x="18" y="88" width="324" height="148" fill="#8a6a55" />
      {/* Kitchen */}
      <rect x="24" y="92" width="153" height="140" fill="#dcebdd" stroke="none" />
      {/* Living room */}
      <rect x="183" y="92" width="153" height="140" fill="#f6e3c5" stroke="none" />
      <path d="M24 218h153v14H24z" fill="#c9a579" stroke="none" />
      <path d="M183 218h153v14H183z" fill="#b98c62" stroke="none" />
      <path d="M50 218v14M92 218v14M134 218v14M210 218v14M252 218v14M294 218v14" stroke="#8a6a4a" strokeWidth="1" opacity="0.6" />
    </g>
  );
}

function Kitchen({ water, food }: { water: number | undefined; food: number | undefined }) {
  return (
    <g stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round">
      {/* Window with curtains */}
      <rect x="38" y="101" width="46" height="34" rx="2" fill="#bfe0ee" />
      <path d="M61 101v34M38 118h46" fill="none" />
      <path d="M36 99h12q-2 20-12 30zM86 99H74q2 20 12 30z" fill="#d9804f" />
      {/* Pots on a rail */}
      <path d="M104 103h60" fill="none" strokeWidth="2" />
      <path d="M114 103v9M136 103v7M156 103v11" fill="none" />
      <path d="M106 112h16v7a8 8 0 0 1-16 0z" fill="#3f7a78" />
      <circle cx="136" cy="118" r="8" fill="#5a5f66" />
      <path d="M152 114h8v10a4 4 0 0 1-8 0z" fill="#d29a3a" />

      {/* Food shelf */}
      <rect x="28" y="169" width="145" height="5" rx="1.5" fill="#a9764f" />
      <path d="M36 174v8l9-8M165 174v8l-9-8" fill="#a9764f" />
      {SLOTS.map((i) => (
        <g key={i} transform={`translate(${32 + i * 20} 148)`}>
          <rect x="1" y="1" width="14" height="20" rx="2" fill="none" strokeDasharray="3 2.5" opacity="0.35" />
          <g className={FADE} opacity={i < (food ?? 0) ? 1 : 0}>
            <rect width="16" height="21" rx="2.5" fill="#c3ccd1" />
            <rect y="5" width="16" height="11" fill={["#c8503c", "#e0a03a", "#5f8f56"][i % 3]} />
            <circle cx="8" cy="10.5" r="3" fill="#fbf1d8" stroke="none" />
          </g>
        </g>
      ))}

      {/* Water cans on the floor */}
      {SLOTS.map((i) => (
        <g key={i} transform={`translate(${32 + i * 20} 193)`}>
          <rect x="1" y="7" width="15" height="24" rx="3" fill="none" strokeDasharray="3 2.5" opacity="0.35" />
          <g className={FADE} opacity={i < (water ?? 0) ? 1 : 0}>
            <rect x="3" y="0" width="6" height="6" rx="1" fill="#2f5f8a" />
            <path d="M1 9q0-4 4-4h8l4 5v19q0 3-3 3H4q-3 0-3-3z" fill="#6fb6dd" />
            <path d="M9 9h4v5" fill="none" />
            <path d="M4 20q5-3 11 0v8H4z" fill="#3f8fc4" stroke="none" />
          </g>
        </g>
      ))}

      {food === undefined && <Unknown x={100} y={157} />}
      {water === undefined && <Unknown x={100} y={208} />}
    </g>
  );
}

function Unknown({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="11" fill="#fff8e6" />
      <text x={x} y={y + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill={OUTLINE} stroke="none">
        ?
      </text>
    </g>
  );
}

type RoomProps = Pick<Props, "adults" | "children" | "pets" | "warm" | "light" | "blackout">;

/** x positions for `count` figures, centred around `center`. */
function row(count: number, center: number, gap: number): number[] {
  return Array.from({ length: count }, (_, i) => center + (i - (count - 1) / 2) * gap);
}

function LivingRoom({ adults, children, pets, warm, light, blackout }: RoomProps) {
  const shownAdults = Math.min(adults, MAX_FIGURES);
  const shownChildren = Math.min(children, MAX_FIGURES);
  const extra = adults - shownAdults + (children - shownChildren);

  return (
    <g stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round">
      {/* Picture and window */}
      <rect x="194" y="104" width="30" height="24" rx="1.5" fill="#fffaf0" />
      <path d="M197 124l8-11 6 7 4-4 7 8z" fill="#6b977a" stroke="none" />
      <rect x="284" y="102" width="40" height="34" rx="2" fill={blackout ? "#33436e" : "#bfe0ee"} />
      <path d="M304 102v34" fill="none" />

      {/* Ceiling lamp: lit only while the power is on */}
      <path d="M254 92v12" fill="none" />
      <path d="M242 116q1-12 12-12t12 12z" fill="#3f6b4f" />
      <ellipse cx="254" cy="117" rx="6" ry="3" fill={blackout ? "#8b8f94" : "#ffe58a"} />
      <path d="M244 120l-14 34h48l-14-34z" fill="#fff2b0" stroke="none" className={FADE} opacity={blackout ? 0 : 0.35} />

      {/* Sofa */}
      <rect x="192" y="166" width="108" height="38" rx="9" fill="#7c9a8a" />
      <rect x="186" y="182" width="16" height="30" rx="6" fill="#67857a" />
      <rect x="290" y="182" width="16" height="30" rx="6" fill="#67857a" />
      <rect x="198" y="193" width="96" height="17" rx="5" fill="#8fae9c" />
      <path d="M192 212v7M300 212v7" strokeWidth="3" />

      {row(shownAdults, 246, shownAdults > 3 ? 24 : 30).map((x, i) => (
        <Person key={i} x={x} y={196} scale={1} body={ADULT_COLORS[i]} skin={SKIN[i]} hair={HAIR[i]} blanket={warm && blackout} />
      ))}
      {row(shownChildren, 246, shownChildren > 3 ? 23 : 27).map((x, i) => (
        <Person key={i} x={x} y={225} scale={0.72} body={CHILD_COLORS[i]} skin={SKIN[(i + 2) % 4]} hair={HAIR[(i + 1) % 4]} blanket={warm && blackout} />
      ))}

      {/* Folded blankets, ready to use */}
      {warm && !blackout && (
        <g transform="translate(186 210)">
          <rect y="10" width="28" height="7" rx="3" fill="#b8577a" />
          <rect x="2" y="3" width="25" height="7" rx="3" fill="#d29a3a" />
          <rect x="4" y="-3" width="21" height="6" rx="3" fill="#5b86b5" />
        </g>
      )}

      {pets && <Cat />}

      {/* Side table with torch and power bank */}
      <path d="M306 205h28M310 205v18M330 205v18" fill="none" strokeWidth="2.5" />
      {light && (
        <g>
          <rect x="311" y="190" width="9" height="15" rx="2" fill="#d9523f" />
          <path d="M308 190l2-5h11l2 5z" fill="#ffe58a" />
          <rect x="322" y="196" width="9" height="9" rx="1.5" fill="#3b4250" />
          <circle cx="326.5" cy="200.5" r="1.6" fill="#7ddc8a" stroke="none" />
        </g>
      )}

      {extra > 0 && (
        <g>
          <rect x="190" y="136" width="30" height="17" rx="8.5" fill="#fff8e6" />
          <text x="205" y="148.5" textAnchor="middle" fontSize="11" fontWeight="700" fill={OUTLINE} stroke="none">
            +{extra}
          </text>
        </g>
      )}
    </g>
  );
}

type PersonProps = { x: number; y: number; scale: number; body: string; skin: string; hair: string; blanket: boolean };

/** A sitting person. (x, y) is the middle of the bottom edge. */
function Person({ x, y, scale, body, skin, hair, blanket }: PersonProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-12 0v-15q0-12 12-12t12 12V0z" fill={body} />
      <circle cy="-36" r="9.5" fill={skin} />
      <path d="M-9.5-36q-1-11 9.5-11t9.5 11q-5-1-8-6-4 5-11 6z" fill={hair} />
      <path d="M-4-35h.1M4-35h.1" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M-3-31q3 2.5 6 0" fill="none" strokeLinecap="round" />
      {blanket && (
        <g>
          <path d="M-14 1l3-21q11 9 22 0l3 21z" fill="#e3b04b" />
          <path d="M-11-11q11 6 22 0M-12-4q12 4 24 0" fill="none" stroke="#a8702a" />
        </g>
      )}
    </g>
  );
}

function Cat() {
  return (
    <g transform="translate(297 228)" fill="#d98c4a">
      <path d="M7-3q9 1 7-11" fill="none" stroke="#d98c4a" strokeWidth="4" strokeLinecap="round" />
      <path d="M-9 0q-1-15 8-15t9 15z" />
      <path d="M-11-15l-1-12 7 5h5l6-5-1 12q-2 6-8 6t-8-6z" />
      <path d="M-6-17h.1M1-17h.1" strokeWidth="2.2" strokeLinecap="round" />
    </g>
  );
}
