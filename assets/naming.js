/**
 * Output-naming convention retained from the live frontend:
 * https://thedtl.github.io/toc-creator-ui/app.js?v=20260801-reset-route-tokens
 * Observed 2026-09-05; complete live asset SHA-256:
 * 285436b395e6f022c8de42b6dd1f1ac0ffc1630d64bcff32a82669be8fd2d3c2
 *
 * buildFilename({title, contributors:[{role,last,first}], mmsId, oclc, sourceCode})
 * binds ordinary values instead of the live form. The filename formatter,
 * contributor credits, sanitization, ID extraction and metadata suggestions
 * retain the live convention, including observed titles and subtitles.
 * Confirmed primary-source translations add
 * observed "Translated by" credits after the title; modern translations do not.
 * The experimental fallback uses the source name when visible
 * metadata is missing and also preserves dot-form source codes (1.4330).
 * This module neither reads PDFs nor calls a provider.
 */
const CONTRIBUTOR_ROLES = {
  author: { label: "Author" },
  editor: { label: "Editor", primarySingle: "ed.", primaryPlural: "eds.", secondary: "Edited by" },
  compiler: { label: "Compiler", primarySingle: "comp.", primaryPlural: "comps.", secondary: "Compiled by" },
  translator: { label: "Translator", secondary: "Translated by" },
};
const CONTRIBUTOR_ROLE_ORDER = ["author", "editor", "compiler", "translator"];

function cleanFilenamePart(value) {
  return (value || "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripBookmarkedSuffix(value) {
  return (value || "")
    .replace(/\s*\[bookmarked\]\s*$/i, "")
    .replace(/\s*\(bookmarked\)\s*$/i, "")
    .trim();
}

function normalizeIdentifier(value) {
  return cleanFilenamePart(value)
    .replace(/\b(?:mms\s*id|oclc|ocn)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSourceCode(value) {
  return cleanFilenamePart(value)
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeContributorRole(role) {
  const cleaned = cleanFilenamePart(role).toLowerCase();
  return CONTRIBUTOR_ROLES[cleaned] ? cleaned : "author";
}

function normalizeContributor(contributor = {}) {
  return {
    role: normalizeContributorRole(contributor.role),
    last: cleanFilenamePart(contributor.last),
    first: cleanFilenamePart(contributor.first),
  };
}

function normalizeContributors(contributors = []) {
  return contributors
    .map(normalizeContributor)
    .filter((contributor) => contributor.last || contributor.first);
}

function contributorName(contributor, invert = false) {
  const normalized = normalizeContributor(contributor);
  if (normalized.last && normalized.first) {
    return invert ? `${normalized.last}, ${normalized.first}` : `${normalized.first} ${normalized.last}`;
  }
  return normalized.last || normalized.first;
}

function joinContributorNames(contributors, invertFirst = true) {
  const people = normalizeContributors(contributors);
  const names = people
    .map((contributor, index) => contributorName(contributor, invertFirst && index === 0))
    .filter(Boolean);
  if (names.length > 3 && people.every(person => person.role === "editor")) {
    return `${names[0]}${invertFirst ? "," : ""} et al.`;
  }
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return invertFirst ? `${names[0]}, and ${names[1]}` : `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function primaryContributorCredit(role, contributors) {
  const names = joinContributorNames(contributors, true);
  if (!names) return "";
  const roleConfig = CONTRIBUTOR_ROLES[normalizeContributorRole(role)];
  if (!roleConfig?.primarySingle) return names;
  const suffix = normalizeContributors(contributors).length > 1 ? roleConfig.primaryPlural : roleConfig.primarySingle;
  return `${names}, ${suffix}`;
}

function secondaryContributorCredit(role, contributors) {
  const names = joinContributorNames(contributors, false);
  const label = CONTRIBUTOR_ROLES[normalizeContributorRole(role)]?.secondary;
  return names && label ? `${label} ${names}` : "";
}

function isSourceCodeCandidate(value) {
  const code = normalizeSourceCode(value);
  if (!/[0-9]/.test(code)) return false;
  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+$/.test(code)) return false;
  const segments = code.split("-");
  return code.length <= 14 && segments.length <= 4 && segments.some((segment) => segment.length <= 2);
}

function addSourceCode(codes, value) {
  const code = normalizeSourceCode(value);
  if (code && isSourceCodeCandidate(code) && !codes.includes(code)) {
    codes.push(code);
  }
}

function extractFilenameIdentifiers(value) {
  let text = stripBookmarkedSuffix((value || "").normalize("NFC").replace(/\.pdf$/i, ""));
  const slugged = !/\s/.test(text);
  let mmsId = "";
  let oclc = "";
  const sourceCodes = [];

  text = text.replace(/[\s_-]+(\d{1,3}\.\d{3,5})[.\s]*$/, (match, code) => {
    sourceCodes.push(code); return " ";
  });

  text = text.replace(/\b(?:oclc|ocn)\b[\s:_-]*(\d{6,})\b/gi, (match, id) => {
    if (!oclc) oclc = id;
    return " ";
  });

  text = text.replace(/\bmms[\s_-]*id\b[\s:_-]*(\d{12,})(?:[\s_-]+([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+))?/gi, (match, id, code) => {
    if (!mmsId) mmsId = id;
    if (code) addSourceCode(sourceCodes, code);
    return " ";
  });

  text = text.replace(/\b(\d{12,})(?:[-_\s]+([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+))?\b/g, (match, id, code) => {
    if (!mmsId) {
      mmsId = id;
    }
    if (code) addSourceCode(sourceCodes, code);
    return " ";
  });

  text = text.replace(/\b(\d{6,11})\b/g, (match, id) => {
    if (!oclc) {
      oclc = id;
      return " ";
    }
    return id;
  });

  text = text.replace(/\b([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)\b/g, (match, code) => {
    if (isSourceCodeCandidate(code)) {
      addSourceCode(sourceCodes, code);
      return " ";
    }
    return match;
  });

  return {
    text: text.replace(slugged ? /[_-]+/g : /_+/g, " ").replace(/\s+/g, " ").replace(/^[\s.,-]+|[\s.,-]+$/g, ""),
    mmsId,
    oclc,
    sourceCode: sourceCodes[0] || "",
  };
}

function joinMetadataParts(...parts) {
  return parts
    .map((part) => cleanFilenamePart(part))
    .filter(Boolean)
    .join(": ");
}

function equivalentText(a, b) {
  const normalize = (value) => cleanFilenamePart(value).toLocaleLowerCase();
  return normalize(a) && normalize(a) === normalize(b);
}

function bracketedEquivalent(original, equivalent) {
  const base = cleanFilenamePart(original);
  const bracket = cleanFilenamePart(equivalent);
  if (!base) return bracket;
  if (!bracket || equivalentText(base, bracket)) return base;
  return `${base} [${bracket}]`;
}

function containsNonLatinLetters(value) {
  for (const char of cleanFilenamePart(value)) {
    if (/\p{L}/u.test(char) && !/\p{Script=Latin}/u.test(char)) return true;
  }
  return false;
}

function englishTitleDisplay(value, observedAcronyms = []) {
  const text = typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  const words = [...text.matchAll(/\p{L}[\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu)];
  const acronyms = new Set((Array.isArray(observedAcronyms) ? observedAcronyms : [])
    .filter(value => typeof value === "string").map(value => value.normalize("NFC")));
  const small = new Set("a an the and but for or nor as at by from in into of off on onto over per to up via with vs".split(" "));
  const roman = /^(?=[MDCLXVI]+$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
  return text.replace(/\p{L}[\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu, (word, offset) => {
    // Exact observations protect casing, never repair a differently read token.
    if (acronyms.has(word) || roman.test(word) || /\p{N}/u.test(word)
        || !/^[\p{Script=Latin}\p{M}'’]+$/u.test(word)
        || (word !== word.toUpperCase() && /\p{Lu}/u.test(word.slice(1)))) return word;
    const before = text.slice(0, offset), after = text.slice(offset + word.length);
    const boundary = (offset === words[0]?.index && !/[\p{L}\p{N}]/u.test(before))
      || (!/[\p{L}\p{N}]/u.test(after)) || /[:.!?—–][\s"'“”‘’(]*$/u.test(before);
    const lower = word.toLowerCase();
    return small.has(lower) && !boundary ? lower : lower[0].toUpperCase() + lower.slice(1);
  });
}

function suggestedTitleValue(metadata) {
  const englishDisplay = value => englishTitleDisplay(value, metadata?.title_acronyms);
  const originalDisplay = metadata?.is_english === true ? englishDisplay
    : value => proseTitleDisplay(value, metadata?.language, metadata?.title_acronyms, metadata?.title_prose_capitals);
  const original = cleanFilenamePart(originalDisplay(metadata?.title_original));
  const english = cleanFilenamePart(englishDisplay(metadata?.title_english));
  const originalFull = original ? joinMetadataParts(original, originalDisplay(metadata?.subtitle_original)) : "";
  const englishFull = english ? joinMetadataParts(english, englishDisplay(metadata?.subtitle_english)) : "";
  let title = containsNonLatinLetters(original) ? bracketedEquivalent(originalFull, englishFull) : originalFull || englishFull;
  // Work-volume designations remain part of the editable title suggestion.
  const volume = typeof metadata?.work_volume === "string" ? cleanFilenamePart(metadata.work_volume) : "";
  for (const [field, observed] of [["work_volume", volume], ["bible_commentary_volume", metadata?.bible_commentary_volume]]) {
    if (typeof observed !== "string" || !observed) continue;
    const rawVolume = cleanFilenamePart(observed), volumeDisplay = suggestedVolumeDisplay(observed, metadata?.metadata_acronyms?.[field]);
    if (!/^(?:volume|vol\.?)\s+\S/iu.test(rawVolume)) continue;
    const literal = rawVolume.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    // Replace only this observed designation, not title words or a different volume.
    title = title.replace(new RegExp(`(^|[^\\p{L}\\p{N}\\p{M}])${literal}(?=$|[^\\p{L}\\p{N}\\p{M}])`, "giu"),
      (_, boundary) => boundary + volumeDisplay);
  }
  return appendObservedTitleDetail(title, suggestedVolumeDisplay(volume, metadata?.metadata_acronyms?.work_volume));
}

function suggestedMetadataDisplay(value, observedAcronyms = [], style = "plain") {
  const text = cleanFilenamePart(typeof value === "string" ? value : "");
  const keep = new Set((Array.isArray(observedAcronyms) ? observedAcronyms : [])
    .filter(word => typeof word === "string").map(word => word.normalize("NFC")));
  const roman = /^(?=[MDCLXVI]+$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
  const connector = /^(?:a|an|the|and|or|for|of|on|in|to|at|by|with|de|du|des|la|le|les|et|del|el|los|las|y|e|di|da|do|dos|der|die|das|und|von)$/i;
  return text.replace(/[\p{L}\p{M}\p{N}]+/gu, (word, offset) => {
    const before = text.slice(0, offset), after = text.slice(offset + word.length);
    if (word === "S" && /\p{L}{2,}['’]$/u.test(before) && !keep.has(word)) return "s";
    const nameSuffix = style === "name" && /^[IVX]+$/.test(word) && /\p{L}/u.test(before) && /^[.,;)]*\s*$/u.test(after);
    if (keep.has(word) || (roman.test(word) && (style === "number" || nameSuffix))
        || word !== word.toUpperCase() || word === word.toLowerCase()) return word;
    if (style === "organization" && /\p{L}/u.test(before) && /\p{L}/u.test(after)
        && (connector.test(word) || /^[DLJ]$/.test(word) && /^['’]/u.test(after))) return word.toLowerCase();
    if ([...word].length === 1) return word;
    if (/^\d+(?:ST|ND|RD|TH)$/.test(word)) return word.toLowerCase();
    if (/\p{N}/u.test(word)) return word; // Keep volume identifiers such as 40B.
    const [first, ...rest] = [...word.toLowerCase()];
    return first.toUpperCase() + rest.join("");
  });
}

function suggestedVolumeDisplay(value, observedAcronyms = []) {
  return suggestedMetadataDisplay(value, observedAcronyms, "number").replace(/^(?:volume|vol\.?)\s+(?=\S)/iu, "vol. ");
}

function proseTitleDisplay(value, language, observedAcronyms = [], proseCapitals = null) {
  const text = typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  // Legacy observations cannot establish proper names or language-specific noun casing.
  if (!Array.isArray(proseCapitals) || typeof language !== "string" || !language.trim()
      || /^(?:unknown|other|und)$/i.test(language.trim())) return text;
  const locale = /^(?:tr|tur|turkish)$/i.test(language) ? "tr" : /^(?:az|aze|azerbaijani)$/i.test(language) ? "az" : "und";
  const acronyms = new Set((Array.isArray(observedAcronyms) ? observedAcronyms : [])
    .filter(word => typeof word === "string" && word === word.toLocaleUpperCase(locale)).map(word => word.normalize("NFC")));
  const capitals = new Set(proseCapitals.filter(word => typeof word === "string").map(word => word.normalize("NFC")));
  const roman = /^(?=[MDCLXVI]+$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
  // Use only existing separators; do not infer a subtitle from typography or wording.
  return text.split(/(:\s+)/).map((part, index) => {
    if (index % 2) return part;
    let first = true;
    return part.replace(/\p{L}[\p{L}\p{M}]*/gu, (word, offset) => {
      const initial = first;
      first = false;
      const lower = word.toLocaleLowerCase(locale);
      if (acronyms.has(word) || (roman.test(word) && !/^['’]\p{L}/u.test(part.slice(offset + word.length)))
          || (word !== word.toLocaleUpperCase(locale) && /\p{Lu}/u.test(word.slice(1)))) return word;
      return initial || capitals.has(word) ? lower[0].toLocaleUpperCase(locale) + lower.slice(1) : lower;
    });
  }).join("");
}

function appendObservedTitleDetail(title, detail) {
  if (!title || !detail) return title;
  const literal = detail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  if (new RegExp(`(^|[^\\p{L}\\p{N}\\p{M}])${literal}($|[^\\p{L}\\p{N}\\p{M}])`, "iu").test(title)) return title;
  return `${title}${/[.!?。！？]$/u.test(title) ? " " : ". "}${detail}`;
}

function suggestedAuthorDisplay(metadata) {
  const original = cleanFilenamePart(metadata?.author_original);
  const romanized = cleanFilenamePart(metadata?.author_romanized);
  const westernName = joinMetadataParts(metadata?.author_first, metadata?.author_last).replace(/: /g, " ");
  if (containsNonLatinLetters(original)) return bracketedEquivalent(original, romanized);
  return original || westernName || romanized;
}

function metadataCreatorRoleIsContributor(metadata) {
  const role = cleanFilenamePart(metadata?.creator_role).toLowerCase();
  return !role || ["author", "editor", "compiler"].includes(role);
}

function contributorRoleFromMetadata(metadata) {
  const role = cleanFilenamePart(metadata?.creator_role).toLowerCase();
  if (role.includes("edit")) return "editor";
  if (role.includes("compil")) return "compiler";
  if (!role || role.includes("author")) return "author";
  return "";
}

function contributorRoleFromMetadataContributor(contributor) {
  const role = cleanFilenamePart(contributor?.role).toLowerCase();
  if (role === "translator") return "translator";
  if (role.includes("edit")) return "editor";
  if (role.includes("compil")) return "compiler";
  if (!role || role.includes("author")) return "author";
  return "";
}

function suggestedNameParts(original, first, last, fallback) {
  // A whole-name fallback is not evidence of a missing surname. A duplicated
  // split may use the observed whole name once; raw fields and manual edits stay intact.
  if (original && original === first && original === last) return { last: original, first: "" };
  if (first || last) return { last, first };
  return { last: fallback, first: "" };
}

function suggestedContributor(metadata) {
  const role = contributorRoleFromMetadata(metadata);
  if (!role) return null;
  if (metadata.is_english === false) {
    return { role, last: suggestedAuthorDisplay(metadata), first: "" };
  }
  return { role, ...suggestedNameParts(cleanFilenamePart(metadata.author_original),
    cleanFilenamePart(metadata.author_first), cleanFilenamePart(metadata.author_last),
    suggestedAuthorDisplay(metadata)) };
}

function suggestedContributorFromMetadataContributor(contributor, metadata) {
  const role = contributorRoleFromMetadataContributor(contributor);
  if (!role) return null;
  const original = cleanFilenamePart(contributor?.name_original);
  const romanized = cleanFilenamePart(contributor?.name_romanized);
  const first = cleanFilenamePart(contributor?.first);
  const last = cleanFilenamePart(contributor?.last);
  if (metadata?.is_english === false && containsNonLatinLetters(original)) {
    return { role, last: bracketedEquivalent(original, romanized), first: "" };
  }
  return { role, ...suggestedNameParts(original, first, last, original || romanized) };
}

function suggestedContributors(metadata) {
  const contributors = Array.isArray(metadata?.contributors)
    ? metadata.contributors
      .map((contributor) => suggestedContributorFromMetadataContributor(contributor, metadata))
      .filter(Boolean)
      .filter((contributor) => cleanFilenamePart(contributor.last) || cleanFilenamePart(contributor.first))
    : [];
  const primaryContributors = contributors.filter((contributor) => ["author", "editor"].includes(contributor.role));
  const translators = metadata?.primary_source_translation === true
    ? contributors.filter((contributor) => contributor.role === "translator") : [];
  if (primaryContributors.length) return [...primaryContributors, ...translators];
  const compilerContributors = contributors.filter((contributor) => contributor.role === "compiler");
  if (compilerContributors.length) return [...compilerContributors, ...translators];

  const legacyContributor = suggestedContributor(metadata);
  if (!legacyContributor) return translators;
  return cleanFilenamePart(legacyContributor.last) || cleanFilenamePart(legacyContributor.first)
    ? [legacyContributor, ...translators]
    : translators;
}

function metadataHasVisibleEvidence(metadata) {
  const page = Number(metadata?.evidence_page);
  return Number.isFinite(page) && page > 0 && cleanFilenamePart(metadata?.evidence).length >= 8;
}
/** Bind the existing form-oriented formatter to supplied values, without reformatting it. */
export function buildFilename(values = {}) {
  const els = Object.fromEntries(["title", "mmsId", "oclc", "sourceCode"]
    .map((field) => [field, {value: values[field] || ""}]));
  const getContributorsFromForm = () => normalizeContributors(values.contributors || [])
    .filter((person) => person.role !== "translator" || values.primarySourceTranslation === true);

function buildContributorCredits() {
  const contributors = getContributorsFromForm();
  const byRole = CONTRIBUTOR_ROLE_ORDER.reduce((groups, role) => {
    groups[role] = contributors.filter((contributor) => contributor.role === role);
    return groups;
  }, {});

  if (byRole.author.length) {
    // Do not repeat an already credited author as translator; retain distinct names.
    const authorNames = new Set(byRole.author.map(person => contributorName(person).toLocaleLowerCase()));
    byRole.translator = byRole.translator.filter(person => !authorNames.has(contributorName(person).toLocaleLowerCase()));
    return {
      primary: joinContributorNames(byRole.author, true),
      afterTitle: ["editor", "translator"]
        .map((role) => secondaryContributorCredit(role, byRole[role] || []))
        .filter(Boolean),
    };
  }

  const primaryRole = byRole.editor.length ? "editor" : (byRole.compiler.length ? "compiler" : "");
  const translationCredit = secondaryContributorCredit("translator", byRole.translator);
  if (!primaryRole) return { primary: "", afterTitle: translationCredit ? [translationCredit] : [] };

  return {
    primary: primaryContributorCredit(primaryRole, byRole[primaryRole]),
    afterTitle: translationCredit ? [translationCredit] : [],
  };
}

function buildOutputFilename() {
  const contributorCredits = buildContributorCredits();
  const series = cleanFilenamePart(values.commentarySeries);
  const volume = cleanFilenamePart(values.commentaryVolume);
  // Keep commentary fields through title edits; never parse 40B as a number.
  // An orphan volume cannot identify a series. Users can clear either field.
  const title = appendObservedTitleDetail(
    appendObservedTitleDetail(cleanFilenamePart(els.title.value) || "Untitled", cleanFilenamePart(values.edition)),
    series ? [series, volume].filter(Boolean).join(", ") : "");
  const mmsId = normalizeIdentifier(els.mmsId.value);
  const oclc = cleanFilenamePart(els.oclc.value);
  const sourceCode = normalizeSourceCode(els.sourceCode.value);
  const identifiers = [];
  if (mmsId) identifiers.push(`MMS ID ${mmsId}`);
  if (oclc) identifiers.push(`OCLC ${oclc}`);
  if (sourceCode) identifiers.push(sourceCode);
  const pieces = [
    contributorCredits.primary,
    title,
    ...contributorCredits.afterTitle,
    identifiers.join(", "),
  ].filter(Boolean);
  let base = pieces.join(". ").replace(/\.\s*\./g, ".").trim();
  base = base.replace(/\s+\./g, ".").replace(/\s+/g, " ");

  return `${values.chapterRequestBook === true && !base.startsWith("∗") ? "∗" : ""}${base} [Bookmarked].pdf`;
}

  return buildOutputFilename();
}

/** Match live automatic suggestions; user edits are applied by the review form afterward. */
export function defaultNamingMetadata(sourceFilename = "", observation = {}) {
  const identifiers = extractFilenameIdentifiers(sourceFilename);
  const values = {title: identifiers.text, edition: "", commentarySeries: "", commentaryVolume: "", contributors: [], primarySourceTranslation: false, mmsId: identifiers.mmsId,
    oclc: identifiers.oclc, sourceCode: identifiers.sourceCode,
    namingSource: identifiers.text ? "source_filename" : "missing"};
  if (!observation || observation.error
      || !["high", "medium"].includes(cleanFilenamePart(observation.confidence).toLowerCase())
      || !metadataHasVisibleEvidence(observation)) return values;
  const observedTitle = suggestedTitleValue(observation);
  if (observedTitle) {
    const acronyms = observation.metadata_acronyms || {};
    values.title = observedTitle;
    values.contributors = suggestedContributors(observation).map(person => ({...person,
      first: suggestedMetadataDisplay(person.first, acronyms.contributors, "name"),
      last: suggestedMetadataDisplay(person.last, acronyms.contributors, "name")}));
    values.edition = suggestedMetadataDisplay(observation.edition, acronyms.edition);
    values.commentarySeries = suggestedMetadataDisplay(observation.bible_commentary_series, acronyms.bible_commentary_series, "organization");
    values.commentaryVolume = suggestedVolumeDisplay(observation.bible_commentary_volume, acronyms.bible_commentary_volume);
    values.primarySourceTranslation = observation.primary_source_translation === true;
    values.namingSource = "title_page";
  }
  return values;
}

export {cleanFilenamePart, normalizeIdentifier, normalizeSourceCode, extractFilenameIdentifiers};
