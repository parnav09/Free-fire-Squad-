import { useEffect, useMemo, useState } from "react";
import "./CharactersDatabase.css";
import "./PetDatabase.css";
import { petProfiles } from "../data/petProfiles";
import { petHinglish, petPatchHinglish, petRowHinglish } from "../data/petHinglish";

type PetEntry = {
  id: string;
  name: string;
  aliases: string[];
  status: "verified" | "pending";
  imageUrl: string | null;
  officialUrl?: string;
  profile?: (typeof petProfiles)[string];
};

const pets = ([
  { id: "agumon", name: "Agumon", aliases: ["agumon pet", "digimon"], status: "verified", imageUrl: "https://github.com/user-attachments/assets/c2e4e6c8-0df3-4391-85ab-7b783c90aefa" },
  { id: "kitty", name: "Kitty", aliases: ["kity", "kitti", "kitty pet"], status: "verified", imageUrl: "https://dl.dir.freefiremobile.com/common/web_event/official2.ff.garena.all/20253/472e5dcfa53a985e3de1b6029ffbc183.png", officialUrl: "https://ff.garena.com/en/pets/262" },
  { id: "mechanical-pup", name: "Mechanical Pup", aliases: ["mechanical puppy", "mech pup", "robot pup", "mechanical"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/20229/8aa46eeed19993155610a6d10249e15a.png" },
  { id: "night-panther", name: "Night Panther", aliases: ["night panther pet", "panther", "nite panther"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/3b94b7da654c4adf0ff8e08123f25ac0.png" },
  { id: "detective-panda", name: "Detective Panda", aliases: ["panda", "detective panda pet", "detectiv panda"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/95ef5f2c4e0a853d0cacd397398024b5.png" },
  { id: "shiba", name: "Shiba", aliases: ["shiba inu", "sheba"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/626e3e26675819c5ac979d1bff9e57b4.png" },
  { id: "spirit-fox", name: "Spirit Fox", aliases: ["spiritfox", "spirit fox pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/27c242b7551d9878ab3976c60762f8e9.png" },
  { id: "robo", name: "Robo", aliases: ["robot", "robo pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/2d63e2dc237f54e2b8c4e2d3a74aefd3.png" },
  { id: "poring", name: "Poring", aliases: ["poring pet"], status: "verified", imageUrl: "https://freefirehub.com/pets/poring.png" },
  { id: "ottero", name: "Ottero", aliases: ["otter", "otero", "ottero pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/34f881e51d5ae693959943639bb49e61.png" },
  { id: "falco", name: "Falco", aliases: ["falcon", "falco pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/de1a69971e8bd1969d0efd7023783d36.png" },
  { id: "mr-waggor", name: "Mr. Waggor", aliases: ["mr waggor", "mister waggor", "waggor", "mrwagor"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/460a8ef07ca71bc03d09c19bc435c2c1.png" },
  { id: "rockie", name: "Rockie", aliases: ["rocky", "rockie pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/323b38548c505e6dc71025b107be3362.png" },
  { id: "beaston", name: "Beaston", aliases: ["beast on", "beaston pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/9fade4ce8b5d1d178e59b345224f105b.png" },
  { id: "dreki", name: "Dreki", aliases: ["draki", "dreky", "dreki pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/ecae892eb8e9cee3985cbcb12b6b4126.png" },
  { id: "moony", name: "Moony", aliases: ["moonny", "moony pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/f8015e5f433bf04f3d7dbd52895363aa.png" },
  { id: "dr-beanie", name: "Dr. Beanie", aliases: ["dr beanie", "doctor beanie", "beanie", "drbeanie"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/696bcb5d3b475c2396e5aea4fe0e251a.png" },
  { id: "sensei-tig", name: "Sensei Tig", aliases: ["sensei tiger", "tig", "sensei tig pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/d64c0afc2252385fd95844f14eeaae8f.png" },
  { id: "agent-hop", name: "Agent Hop", aliases: ["agenthop", "hop", "agent hope"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/29aca201fa453f169e2b1abccf9149d8.png" },
  { id: "yeti", name: "Yeti", aliases: ["yetti", "yeti pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/b5cca21ba4f5c6bcd0d3cbda2f6dcd5b.png" },
  { id: "flash", name: "Flash", aliases: ["flash pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/f860e86113b550436b657909f08785c0.png" },
  { id: "zasil", name: "Zasil", aliases: ["zazil", "zasil pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/691078afd4a0ef4b6cf01fd25dc30c5c.png" },
  { id: "finn", name: "Finn", aliases: ["fin", "finn pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/2d0fc806e92bee780bdea0fcc4bfbe96.png" },
  { id: "hoot", name: "Hoot", aliases: ["hoot pet", "owl"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/img/20228/6dd5ad5c2ad552ceabbe786abb0fc26a.png" },
  { id: "fang", name: "Fang", aliases: ["fang pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/20229/e72cf970e6184e4d3841258df9b29ae1.png" },
  { id: "arvon", name: "Arvon", aliases: ["avron", "arwan", "arvon pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/20238/7e9ef2ac80f45ebdb2ee4d4e5fa0653e.png" },
  { id: "kactus", name: "Kactus", aliases: ["cactus", "kaktus", "kactus pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/20236/5add0ec087395e9b3c344fdb8bf7d11a.png" },
  { id: "pug", name: "Pug", aliases: ["pug pet"], status: "verified", imageUrl: "https://cdn.wildflamestudio.com/common/web_event/official2.ff.garena.all/202312/a9b75b4a619d9c9a91b609fa84f05a6c.png" },
] as PetEntry[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));


type PetArtworkProps = { pet: PetEntry; variant: "card" | "profile" };
function PetArtwork({ pet, variant }: PetArtworkProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [pet.id, pet.imageUrl]);
  if (!pet.imageUrl || failed) {
    return variant === "card"
      ? <div className="character-result-monogram pet-result-monogram" aria-label={pet.name}>
          <span>{pet.name.split(/[- .]/).map(part => part[0]).join("").slice(0, 2).toUpperCase()}</span>
          <small>OFFICIAL ART PENDING</small>
        </div>
      : <div className="character-profile-monogram pet-profile-monogram" aria-label={pet.name}>
          <span>{pet.name.split(/[- .]/).map(part => part[0]).join("").slice(0, 2).toUpperCase()}</span>
          <small>OFFICIAL ART PENDING</small>
        </div>;
  }
  return <img className="character-art-image--alok-match-cutout" src={pet.imageUrl}
    alt={pet.name + " official pet artwork"} loading={variant === "card" ? "lazy" : "eager"}
    decoding="async" onError={() => setFailed(true)} />;
}

const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function editDistanceWithin(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previousPrevious: number[] | null = null;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && previousPrevious) {
        value = Math.min(value, previousPrevious[j - 2] + 1);
      }
      current[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > limit) return limit + 1;
    previousPrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

function petNameScore(pet: PetEntry, rawQuery: string) {
  const query = normalize(rawQuery);
  if (!query) return 0;
  const compactQuery = query.replace(/ /g, "");
  const terms = [pet.name, ...pet.aliases].map(normalize);
  let best = 0;
  for (const term of terms) {
    const compactTerm = term.replace(/ /g, "");
    if (term === query || compactTerm === compactQuery) best = Math.max(best, 150);
    else if (term.startsWith(query) || compactTerm.startsWith(compactQuery)) best = Math.max(best, 130);
    else if (term.includes(query) || compactTerm.includes(compactQuery)) best = Math.max(best, 118);
    else {
      const limit = compactQuery.length >= 9 ? 2 : compactQuery.length >= 3 ? 1 : 0;
      if (limit) {
        const distance = editDistanceWithin(compactQuery, compactTerm, limit);
        if (distance <= limit) best = Math.max(best, 108 - distance * 12);
      }
    }
  }
  return best;
}

type Props = { onBack: () => void; initialSelectedPetId?: string | null; selectionMode?: boolean; onSelectPet?: (petId: string) => void; excludePetIds?: string[] };

export default function PetDatabase({ onBack, initialSelectedPetId = null, selectionMode = false, onSelectPet, excludePetIds = [] }: Props) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedPetId);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0);
  const [visibleCount, setVisibleCount] = useState(8);
  const [language, setLanguage] = useState<"en" | "hi-en">("en");
  const isHindi = language === "hi-en";
  const batchSize = 8;
  useEffect(() => {
    const syncVisibleCount = () => setVisibleCount(window.innerWidth > 700 ? pets.length : batchSize);
    syncVisibleCount();
    window.addEventListener("resize", syncVisibleCount);
    return () => window.removeEventListener("resize", syncVisibleCount);
  }, []);
  const selected = pets.find(pet => pet.id === selectedId);
  const matches = useMemo(() => pets
    .map(pet => ({ pet, score: petNameScore(pet, query) }))
    .filter(result => !excludePetIds.includes(result.pet.id) && (!query.trim() || result.score > 0))
    .sort((a, b) => b.score - a.score || a.pet.name.localeCompare(b.pet.name, undefined, { sensitivity: "base" }))
    .map(result => result.pet), [query]);
  const suggestions = useMemo(() => pets
    .map(pet => ({ pet, score: petNameScore(pet, query) }))
    .filter(result => query.trim() && result.score > 0)
    .sort((a, b) => b.score - a.score || a.pet.name.localeCompare(b.pet.name, undefined, { sensitivity: "base" }))
    .filter(result => !excludePetIds.includes(result.pet.id))
    .slice(0, 6), [query, excludePetIds]);
  const profileCount = Object.keys(petProfiles).length;

  const resetToList = () => {
    setSelectedId(null);
    setQuery("");
    setShowSuggestions(false);
    setActiveSuggestionIndex(0);
    setVisibleCount(8);
    window.scrollTo({ top: 0, behavior: "auto" });
  };
  const selectPet = (pet: PetEntry) => {
    setSelectedId(pet.id);
    setShowSuggestions(false);
    setActiveSuggestionIndex(0);
    window.scrollTo({ top: 0, behavior: "auto" });
  };
  const chooseSuggestion = (pet: PetEntry) => {
    setQuery(pet.name);
    setShowSuggestions(false);
    setActiveSuggestionIndex(0);
  };

  const list = (items: string[]) => <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;

  if (selected) {
    const kitty = selected.id === "kitty";
    const profile = petProfiles[selected.id];
    const translated = isHindi ? petHinglish[selected.id] : undefined;
    return <main className="character-database character-profile-page pet-profile-page">
      <div className="character-db-toolbar">
        <button type="button" className="character-back-button" onClick={resetToList}><span aria-hidden="true">←</span> {isHindi ? "Pets par wapas" : "Back to Pets"}</button>
        <div className="character-language-control" role="group" aria-label="Pet profile language">
          <button type="button" className={language === "en" ? "active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
          <button type="button" className={language === "hi-en" ? "active" : ""} aria-pressed={language === "hi-en"} onClick={() => setLanguage("hi-en")}>HI+EN</button>
        </div>
      </div>
      <article className="character-profile">
        <header className="character-profile-identity">
          <div className={`character-profile-art pet-profile-art${selected.imageUrl ? " character-profile-art--alok-match-cutout" : ""}`}>
            <div className="pet-profile-art-glow" />
            <PetArtwork pet={selected} variant="profile" />
          </div>
          <div className="character-profile-heading">
            <h2>{selected.name}</h2>
            <span className="character-confirmed">{profile ? "User-supplied profile · source verification pending" : kitty ? "Official name · cosmetic-only" : "Official name verified"}</span>
            <p className="character-profile-subtitle">{profile ? `${profile.skillType} · ${profile.dataStatus}` : kitty ? "Cosmetic-only pet · No gameplay skill" : "Pet profile template · Details pending"}</p>
            <p className="character-skill-name"><b>Ability:</b> {profile ? profile.skill : kitty ? "None · Cosmetic-only pet" : "Not entered"}</p>
            <p className="character-profile-summary">{profile ? (translated?.summary || profile.summary) : kitty ? (isHindi ? "Kitty sirf appearance ke liye hai; koi active ya passive gameplay skill nahi hai." : "Kitty is an appearance-focused companion. No active or passive gameplay skill is assigned to Kitty.") : "This profile keeps the Character Database structure. Ability and artwork details remain blank until verified from official Garena sources."}</p>
          </div>
        </header>
        <section className="character-ability-section">
          <div className="character-values-table" role="table" aria-label={selected.name + " profile values"}>
            <div className="character-values-row character-values-head" role="row"><span role="columnheader">Ability / Factor</span><span role="columnheader">{isHindi ? "Current value" : "Current value"}</span></div>
            {(profile ? profile.rows : [{ label: "Gameplay ability", value: kitty ? "None" : "Not entered" }, { label: "Skill type", value: kitty ? "No active or passive skill" : "Pending verification" }, { label: "Profile category", value: "Pet" }]).map((row, index) => { const translatedRow = isHindi ? petRowHinglish(row.label, row.value) : row; return <div className="character-values-row" role="row" key={`${row.label}-${index}`}><span role="cell">{translatedRow.label}</span><strong role="cell">{translatedRow.value}</strong></div>; })}
          </div>
          <section className="character-detail-block">
            <h3>{isHindi ? "Ability Effects" : "Ability Effects"}</h3>
            {list(profile ? (translated?.effects || profile.effects) : kitty ? [isHindi ? "Kitty ki koi gameplay ability effect nahi hai." : "Kitty has no gameplay ability effects."] : ["Reserved for verified pet ability information."])}
          </section>
          <section className="character-detail-block">
            <h3>{isHindi ? "Additional Mechanics & Notes" : "Additional Mechanics & Notes"}</h3>
            {list(profile ? (translated?.mechanics || profile.mechanics) : kitty ? [isHindi ? "Kitty sirf cosmetic pet hai; iske liye skill, cooldown ya combat effect assign nahi karna chahiye." : "Kitty is a cosmetic-only pet; do not assign a skill, cooldown, or combat effect.", "Cosmetic appearance and pet emotes are separate from gameplay ability data."] : ["No mechanics have been entered until official source verification is complete."])}
          </section>
          <section className="character-detail-block">
            <h3>{isHindi ? "Patch History" : "Patch History"}</h3>
            {list(profile ? (isHindi ? profile.patchHistory.map(petPatchHinglish) : profile.patchHistory) : kitty ? [isHindi ? "Kitty ki gameplay skill nahi hai, isliye ability changes record nahi hain." : "No gameplay ability changes are recorded for Kitty because it has no gameplay skill."] : ["Reserved for official patch-note history."])}
          </section>
          <section className="character-detail-block character-source-block">
            <h3>{isHindi ? "Official Sources" : "Official Sources"}</h3>
            <ul>
              <li><a href="https://ff.garena.com/en/pets" target="_blank" rel="noreferrer">Garena — Official Free Fire Pets catalogue</a></li>
              {profile ? profile.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a></li>) : kitty && <li><a href="https://ff.garena.com/en/pets/262" target="_blank" rel="noreferrer">Garena — Kitty official pet profile</a></li>}
            </ul>
          </section>
          <div className="character-detail-block pet-artwork-note">
            <h3>{isHindi ? "Official Artwork Status" : "Official Artwork Status"}</h3>
            <p>{profile ? "Official artwork is linked from the source catalogue. If an image fails to load, the profile automatically falls back to its existing placeholder." : kitty ? "Garena’s official Kitty artwork is linked from its pet profile and falls back to the existing placeholder if unavailable." : "Pet artwork is shown from its linked source. Ability values and patch details remain pending source verification."}</p>
          </div>
        </section>
      </article>
    </main>;
  }

  return <main className="character-database pet-character-catalogue">
    <div className="character-db-toolbar">
      <div><button type="button" className="character-back-button" onClick={onBack}><span aria-hidden="true">←</span> {selectionMode ? (isHindi ? "Player overview par wapas" : "Back to Player Overview") : (isHindi ? "Combat Nexus par wapas" : "Back to Combat Nexus")}</button><div className="character-db-eyebrow">SQUAD OS / COMBAT NEXUS</div></div>
      <div className="character-language-control" role="group" aria-label="Pet catalogue language">
        <button type="button" className={language === "en" ? "active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
        <button type="button" className={language === "hi-en" ? "active" : ""} aria-pressed={language === "hi-en"} onClick={() => setLanguage("hi-en")}>HI+EN</button>
      </div>
    </div>
    <header className="character-db-heading">
      <div><div className="character-db-eyebrow">COMPANION DATABASE</div><h1>{selectionMode ? "Choose a Pet" : "Pet Database"}</h1><p>{selectionMode ? "Select a companion for this player. Tap a pet card to choose it." : (isHindi ? "Official pet names, typo-tolerant search aur Character-style individual profiles." : "Official pet names, typo-tolerant search and Character-style individual profiles.")}</p></div>
      <div className="character-db-count"><b>{pets.length}</b><span>PET PROFILES<small>{isHindi ? `${profileCount} detailed profiles · artwork hold par` : `${profileCount} detailed profiles · artwork on hold`}</small></span></div>
    </header>
    <div className="character-search-wrap">
      <label className="character-search" role="search">
        <span aria-hidden="true">⌕</span>
        <input type="search" value={query} onFocus={() => setShowSuggestions(Boolean(query.trim()))}
          onChange={event => { setQuery(event.target.value); setShowSuggestions(Boolean(event.target.value.trim())); setActiveSuggestionIndex(0); }}
          onKeyDown={event => {
            if (event.key === "Escape") setShowSuggestions(false);
            if (event.key === "ArrowDown" && showSuggestions && suggestions.length) { event.preventDefault(); setActiveSuggestionIndex(index => (index + 1) % suggestions.length); }
            if (event.key === "ArrowUp" && showSuggestions && suggestions.length) { event.preventDefault(); setActiveSuggestionIndex(index => (index - 1 + suggestions.length) % suggestions.length); }
            if (event.key === "Enter" && showSuggestions && suggestions.length) { event.preventDefault(); chooseSuggestion(suggestions[activeSuggestionIndex]?.pet || suggestions[0].pet); }
          }}
          placeholder={isHindi ? "Pet ka naam search karein…" : "Search pet name…"} aria-label="Search pets" aria-autocomplete="list" aria-expanded={showSuggestions && suggestions.length > 0} aria-controls="pet-search-suggestions" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        {query && <button type="button" onClick={() => { setQuery(""); setShowSuggestions(false); setActiveSuggestionIndex(0); }} aria-label="Clear search">×</button>}
      </label>
      {showSuggestions && query.trim() && suggestions.length > 0 && <div className="character-search-suggestions" id="pet-search-suggestions" role="listbox" aria-label="Matching pets">
        {suggestions.map((result, index) => <button type="button" role="option" aria-selected={index === activeSuggestionIndex} className={index === activeSuggestionIndex ? "active" : ""} key={result.pet.id} onMouseDown={event => event.preventDefault()} onClick={() => chooseSuggestion(result.pet)}>
          <span className="character-suggestion-name">{result.pet.name}</span><span className="character-suggestion-meta">{result.pet.status === "verified" ? "Official name" : "Unverified slot"}</span>
        </button>)}
      </div>}
    </div>
    <div className="character-results-head"><div><b>PET PROFILES</b><span>{matches.length} {isHindi ? "matches mile" : "matches found"}</span></div><span className="character-sort-label">A–Z · Alphabetical</span></div>
    {matches.length ? <div className="character-profile-grid">
      {(query.trim() ? matches : matches.slice(0, visibleCount)).map(pet => <button type="button" className={`character-result-card${pet.imageUrl ? " character-result-card--alok-match-cutout" : ""}`} key={pet.id} onClick={() => selectionMode && onSelectPet ? onSelectPet(pet.id) : selectPet(pet)}>
        <div className="character-result-art">
          <PetArtwork pet={pet} variant="card" />
        </div>
        <div className="character-result-copy"><span className="character-result-status">{pet.status === "verified" ? "OFFICIAL NAME VERIFIED" : "NAME CONFIRMATION PENDING"}</span><h2>{pet.name}</h2><b>{petProfiles[pet.id] ? petProfiles[pet.id].skill : pet.id === "kitty" ? "Cosmetic-only · No skill" : "Pet profile"}</b><p>{petProfiles[pet.id] ? (isHindi ? (petHinglish[pet.id]?.summary || petProfiles[pet.id].summary) : petProfiles[pet.id].summary) : pet.id === "kitty" ? (isHindi ? "Sirf appearance ke liye; gameplay ability nahi." : "Appearance-focused pet with no gameplay ability.") : "Official name indexed. Detailed profile will be added in its assigned batch."}</p><span className="character-result-open">{selectionMode ? (isHindi ? "Select this pet" : "Choose this pet") : (isHindi ? "Full profile dekhein" : "Open full profile")} </span></div>
        
      </button>)}
    </div> : <div className="character-empty-state"><b>{isHindi ? "Koi matching pet nahi mila" : "No matching pet"}</b><span>{isHindi ? "Dusri spelling ya chhota naam try karein." : "Try another spelling or a shorter name."}</span></div>}
    <div className="character-load-more-wrap">
      {!query.trim() && visibleCount < matches.length && <button type="button" className="character-load-more" onClick={() => setVisibleCount(count => Math.min(count + batchSize, matches.length))}>{isHindi ? "Aur pets" : "More"} <span aria-hidden="true">↓</span></button>}
      <p>{isHindi ? "Pet profiles ke liye Roman Hinglish translation available hai. Artwork hold par hai; supplied values ki source verification pending hai." : "Pet profiles are implemented in six batches. Official pet artwork is shown with transparent cutout framing; unavailable or failed images retain the built-in placeholder."}</p>
    </div>
  </main>;
}
