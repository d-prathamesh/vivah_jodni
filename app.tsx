import React, { useState, useEffect, useMemo } from "react";
import {
  Heart, Users, GitBranch, Sparkles, Plus, Search, ChevronRight,
  MapPin, BookOpen, Award, ArrowLeft, Trash2, UserCircle, Check,
  Loader2, Network, Star, Eye, X, Mail, LogIn, LogOut, ThumbsUp, Phone, Lock
} from "lucide-react";

// =================================================================
// विवाह जोडणी — नातेसंबंधांच्या जाळ्यातून स्थळ सूचना
// =================================================================

const normalizeName = (n) =>
  (n || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[।.,]/g, "");

const splitRelatives = (s) => {
  if (Array.isArray(s))
    return s
      .filter((x) => x && x.name && x.name.trim())
      .map((x) => ({
        name: x.name.trim(),
        gaon: (x.gaon || "").trim(),
        pincode: (x.pincode || "").trim()
      }));
  // Legacy string format: "नाव — गाव, नाव — गाव"
  return (s || "")
    .split(/[,।]/)
    .map((part) => {
      const m = part.split(/\s*[—–\-]\s*/);
      return { name: (m[0] || "").trim(), gaon: (m[1] || "").trim(), pincode: "" };
    })
    .filter((x) => x.name);
};

const getAllRelatives = (p) => {
  const list = [];
  const push = (name, role, gaon, pincode) => {
    if (name && name.trim())
      list.push({
        name: name.trim(),
        role,
        gaon: (gaon || "").trim(),
        pincode: (pincode || "").trim()
      });
  };
  // Paternal — defaults to ajobaGaav/Pin if filled, else candidate's own
  const pGaav = p.ajobaGaav || p.mulGaav;
  const pPin = p.ajobaPin || p.mulGaavPin;
  push(p.ajobaName, "आजोबा (वडिलांचे वडील)", pGaav, pPin);
  push(p.fatherName, "वडील", pGaav, pPin);
  splitRelatives(p.fatherSisters).forEach((r) =>
    push(r.name, "वडिलांची बहीण (आत्या)", r.gaon, r.pincode)
  );
  splitRelatives(p.fatherBrothers).forEach((r) =>
    push(r.name, "वडिलांचा भाऊ (काका)", r.gaon || pGaav, r.pincode || pPin)
  );
  splitRelatives(p.fatherBrothersWives).forEach((r) =>
    push(r.name, "काकू (माहेरचे नाव)", r.gaon, r.pincode)
  );
  // Maternal — defaults to आईचे माहेरगाव
  push(p.motherFatherName, "आजोबा (आईचे वडील)", p.motherMulGaav, p.motherMulGaavPin);
  push(p.motherName, "आई (माहेरचे नाव)", p.motherMulGaav, p.motherMulGaavPin);
  splitRelatives(p.motherSisters).forEach((r) =>
    push(r.name, "मावशी", r.gaon, r.pincode)
  );
  splitRelatives(p.motherBrothers).forEach((r) =>
    push(r.name, "मामा", r.gaon || p.motherMulGaav, r.pincode || p.motherMulGaavPin)
  );
  return list;
};

const findCommonRelatives = (a, b) => {
  const ra = getAllRelatives(a);
  const rb = getAllRelatives(b);
  const common = [];
  for (const x of ra) {
    for (const y of rb) {
      const nameMatch =
        normalizeName(x.name) === normalizeName(y.name) &&
        normalizeName(x.name).length > 2;
      if (nameMatch) {
        const pincodeMatch = x.pincode && y.pincode && x.pincode === y.pincode;
        const gaonMatch =
          x.gaon && y.gaon &&
          normalizeName(x.gaon) === normalizeName(y.gaon);
        common.push({
          name: x.name,
          roleA: x.role,
          roleB: y.role,
          gaonA: x.gaon,
          gaonB: y.gaon,
          pincodeA: x.pincode,
          pincodeB: y.pincode,
          pincodeMatch,
          gaonMatch,
          confidence: pincodeMatch
            ? "अत्यंत उच्च"
            : gaonMatch
              ? "उच्च"
              : x.gaon || y.gaon
                ? "तपासा"
                : "मध्यम"
        });
      }
    }
  }
  return common;
};

// एकाच्या अपेक्षा दुसर्‍याच्या प्रोफाइलशी किती जुळतात — uni-directional check (0-15 गुण)
const _expectationFit = (self, other) => {
  if (!self || !other) return 0;
  let s = 0;
  // वयोमर्यादा (3 गुण)
  const oAge = parseInt(other.age, 10);
  const minA = parseInt(self.expMinAge, 10);
  const maxA = parseInt(self.expMaxAge, 10);
  if (oAge && minA && maxA && oAge >= minA && oAge <= maxA) s += 3;
  // वैवाहिक स्थिती (2 गुण)
  if (!self.expMaritalStatus || self.expMaritalStatus === "अविवाहित" || (self.expMaritalStatus || "").includes("कोणतीही")) s += 2;
  // जात अपेक्षा (3 गुण)
  const cp = self.expCastePref || "";
  if (cp.includes("त्याच जातीचे") && self.jaat && other.jaat && self.jaat === other.jaat) s += 3;
  else if (cp.includes("त्याच जात व उपजातीचे") && self.upjaat === other.upjaat) s += 3;
  else if (cp.includes("कोणत्याही")) s += 2;
  // शिक्षण (3 गुण)
  const ee = self.expMinEducation || "";
  const oe = (other.education || "") + " " + (other.educationLevel || "");
  if (ee.includes("कोणतेही")) s += 2;
  else if (ee && oe && oe.toLowerCase().includes((ee.split("(")[0] || "").trim().toLowerCase().split(" ")[0])) s += 3;
  // व्यवसाय (2 गुण)
  const eo = self.expOccupation || "";
  const oo = (other.occupation || "") + " " + (other.employmentType || "");
  if (eo.includes("कोणताही")) s += 1;
  else if (eo && oo && oo.toLowerCase().includes((eo.split(" ")[0] || "").toLowerCase())) s += 2;
  // आर्थिक (2 गुण — सहमतीचे assume केले)
  if (self.expFinancial) s += 2;
  return s;
};

// जात-अपेक्षा निकष — self ची expCastePref other शी जुळते का?
const _matchesCastePref = (self, other) => {
  if (!self || !other) return true;
  const pref = (self.expCastePref || "").trim();
  if (!pref) return true; // No pref = any caste accepted
  if (pref.includes("कोणत्याही")) return true;
  if (pref.includes("त्याच जात व उपजातीचे")) return !!(self.upjaat && other.upjaat && self.upjaat === other.upjaat);
  if (pref.includes("त्याच जातीचे")) return !!(self.jaat && other.jaat && self.jaat === other.jaat);
  return true; // unknown = pass
};

const calculateMatchScore = (a, b, commons) => {
  let score = 0;
  if (a.jaat && b.jaat && a.jaat === b.jaat) score += 30;
  if (a.upjaat && b.upjaat && a.upjaat === b.upjaat) score += 15;
  if (a.kuldaivat && b.kuldaivat && a.kuldaivat === b.kuldaivat) score += 10;
  if (a.gotra && b.gotra && a.gotra !== b.gotra) score += 15;
  if (a.mulGaav && b.mulGaav && a.mulGaav !== b.mulGaav) score += 5;
  // Strongest: pincode-verified > gaon-matched > just name
  const verified = commons.filter((c) => c.pincodeMatch).length;
  const strong = commons.filter((c) => c.gaonMatch && !c.pincodeMatch).length;
  const weak = commons.length - verified - strong;
  score += Math.min(verified * 18 + strong * 12 + weak * 6, 35);
  // द्वि-दिशा अपेक्षा जुळणी — दोघांच्या एकमेकाबद्दलच्या अपेक्षा जुळल्यास प्राधान्य
  const aWantsB = _expectationFit(a, b);
  const bWantsA = _expectationFit(b, a);
  // बोनस: एकट्या जुळणी पेक्षा दोन्ही दिशा जुळणे जास्त मौल्यवान (multiplier)
  const bothMatch = aWantsB > 0 && bWantsA > 0;
  score += aWantsB + bWantsA + (bothMatch ? 10 : 0);
  return Math.min(score, 100);
};

const hasStorage = () =>
  typeof window !== "undefined" && window.storage && typeof window.storage.set === "function";

// Pin code → village lookup via Anthropic API (CORS-allowed in artifact, cached)
const PIN_CACHE = {};
// AI विश्लेषण cache — एकदा analyze झालेले जोडे re-fetch नकोत (rate limit वाचवते)
const AI_CACHE = {};

// === User session + Interests (likes) tracking ===
// interest graph: { [fromEmail]: [toProfileId, ...] } stored as single JSON
const _loadInterestGraph = async () => {
  if (!hasStorage()) return {};
  try {
    const r = await window.storage.get("interests:graph");
    return r && r.value ? JSON.parse(r.value) : {};
  } catch (e) { return {}; }
};
const _saveInterestGraph = async (g) => {
  if (!hasStorage()) return;
  try { await window.storage.set("interests:graph", JSON.stringify(g)); } catch (e) {}
};
const addInterest = async (fromEmail, toId) => {
  const g = await _loadInterestGraph();
  const list = g[fromEmail] || [];
  if (!list.includes(toId)) list.push(toId);
  g[fromEmail] = list;
  await _saveInterestGraph(g);
  return g;
};
const removeInterest = async (fromEmail, toId) => {
  const g = await _loadInterestGraph();
  g[fromEmail] = (g[fromEmail] || []).filter((id) => id !== toId);
  await _saveInterestGraph(g);
  return g;
};
// Session storage (logged-in user email)
const _loadSession = async () => {
  if (!hasStorage()) return null;
  try {
    const r = await window.storage.get("session:currentUserEmail");
    return r && r.value ? r.value : null;
  } catch (e) { return null; }
};
const _saveSession = async (email) => {
  if (!hasStorage()) return;
  try {
    if (email) await window.storage.set("session:currentUserEmail", email);
    else await window.storage.delete("session:currentUserEmail");
  } catch (e) {}
};

// === Unlock graph (paid profiles) — { [fromEmail]: [unlockedProfileId, ...] } ===
const _loadUnlockGraph = async () => {
  if (!hasStorage()) return {};
  try {
    const r = await window.storage.get("unlocks:graph");
    return r && r.value ? JSON.parse(r.value) : {};
  } catch (e) { return {}; }
};
const _saveUnlockGraph = async (g) => {
  if (!hasStorage()) return;
  try { await window.storage.set("unlocks:graph", JSON.stringify(g)); } catch (e) {}
};
const addUnlock = async (fromEmail, toId) => {
  const g = await _loadUnlockGraph();
  const list = g[fromEmail] || [];
  if (!list.includes(toId)) list.push(toId);
  g[fromEmail] = list;
  await _saveUnlockGraph(g);
  return g;
};

// सरनेम मास्क — पहिले नाव दिसते, उरलेले शब्द •••• ने bullets ने
const maskSurname = (name) => {
  if (!name) return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0];
  return parts[0] + " " + parts.slice(1).map(() => "••••").join(" ");
};

// === Admin module — एडमिन ईमेल, स्टोरेज, GST, चलन utilities ===
const ADMIN_EMAIL = "admin@vivahjodani.com";
const isAdminEmail = (e) => (e || "").toLowerCase().trim() === ADMIN_EMAIL;
const HSN_MATRIMONIAL = "998596"; // SAC code: matrimonial / matchmaking सेवा
const GST_RATE = 0.18;             // १८% standard GST on services
// === Razorpay Payment Gateway ===
const RAZORPAY_KEY = "rzp_test_T0izhtpYBYKFFl"; // Test mode key
const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

const _loadAdmin = async (key) => {
  if (!hasStorage()) return null;
  try {
    const r = await window.storage.get("admin:" + key);
    return r && r.value ? JSON.parse(r.value) : null;
  } catch (e) { return null; }
};
const _saveAdmin = async (key, value) => {
  if (!hasStorage()) return;
  try { await window.storage.set("admin:" + key, JSON.stringify(value)); } catch (e) {}
};

// व्यवहार लॉग (Transaction logging) — CA-style ledger entry
const logTransaction = async (txn) => {
  const list = (await _loadAdmin("transactions")) || [];
  list.push(txn);
  await _saveAdmin("transactions", list);
  return list;
};

// GST split — intra-state CGST+SGST, inter-state IGST (CA compliant)
const computeGST = (totalAmount, isIntraState = true) => {
  const total = Number(totalAmount) || 0;
  const base = total / (1 + GST_RATE);          // GST-exclusive amount
  const gstAmt = total - base;
  const round2 = (n) => Math.round(n * 100) / 100;
  if (isIntraState) {
    return {
      base: round2(base),
      cgst: round2(gstAmt / 2),
      sgst: round2(gstAmt / 2),
      igst: 0,
      total: round2(total)
    };
  }
  return { base: round2(base), cgst: 0, sgst: 0, igst: round2(gstAmt), total: round2(total) };
};

// भारतीय चलन format (₹1,23,456.00)
const formatINR = (n) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
// दिनांक format
const formatDate = (ts) => {
  if (!ts) return "—";
  const d = new Date(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const formatDateTime = (ts) => {
  if (!ts) return "—";
  const d = new Date(ts);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

// स्थानिक नियम-आधारित विश्लेषण — API अनुपलब्ध असताना fallback (कोणतीही API call नाही)
const generateLocalAnalysis = (a, b, commons, score) => {
  const L = [];
  L.push("**१. सामायिक व्यक्तीमार्फत ओळख:**");
  if (commons.length > 0) {
    commons.slice(0, 4).forEach((c) => {
      const conf = c.pincodeMatch
        ? "अत्यंत उच्च (पिन कोड पडताळला)"
        : c.gaonMatch ? "उच्च (गाव जुळले)" : "मध्यम (फक्त नाव जुळले)";
      L.push("• " + c.name + " — " + a.name + "चे " + c.roleA + (c.gaonA ? " (" + c.gaonA + ")" : "") +
        ", " + b.name + "चे " + c.roleB + (c.gaonB ? " (" + c.gaonB + ")" : "") + ". विश्वासार्हता: " + conf + ".");
    });
  } else {
    L.push("दोन्ही कुटुंबांत थेट सामायिक व्यक्ती आढळली नाही.");
  }
  const verified = commons.filter((c) => c.pincodeMatch).length;
  const gaonOnly = commons.filter((c) => c.gaonMatch && !c.pincodeMatch).length;
  L.push("\n**२. नात्याची जवळीक:**");
  if (verified >= 2) L.push("दोन किंवा अधिक पिन-पडताळित सामायिक व्यक्ती — हे जवळचे (पहिले/दुसरे चुलत प्रकारचे) रक्तसंबंध असण्याची शक्यता मोठी आहे.");
  else if (verified === 1) L.push("एक पिन-पडताळित सामायिक व्यक्ती — दोन कुटुंबे एकाच गावी/परिसरातून जोडलेली. नाते जवळचे ते मध्यम.");
  else if (gaonOnly > 0) L.push("नावे जुळतात आणि गाव सामान्य — हे दूरचे नाते किंवा सामाजिक ओळख असू शकते.");
  else if (commons.length > 0) L.push("फक्त नावसाध्य आहे, गाव/पिन वेगळे — हे योगायोग देखील असू शकतो. प्रत्यक्ष चौकशी आवश्यक.");
  else L.push("थेट नाते आढळले नाही — दोन्ही कुटुंबे स्वतंत्र.");
  L.push("\n**३. विवाहासाठी सल्ला:**");
  const sameGotra = a.gotra && b.gotra && a.gotra === b.gotra;
  const sameJaat = a.jaat && b.jaat && a.jaat === b.jaat;
  if (sameGotra) L.push("⚠ चेतावणी: दोन्हींचे गोत्र एकच (" + a.gotra + ") — पारंपरिक रीतीनुसार सगोत्र विवाह टाळावा.");
  else if (verified >= 2) L.push("⚠ काळजी: अनेक पिन-पडताळित सामायिक नातेवाईक — जवळचे रक्तसंबंध शक्य. वडीलधाऱ्यांचा सल्ला घेणे आवश्यक.");
  else if (sameJaat && score >= 70) L.push("✓ जात, कुलदैवत, गोत्र अनुकूल आहेत. नाते दूरचे/शेजार-ओळखीचे असल्यास हा विवाहासाठी अत्यंत योग्य योग.");
  else if (sameJaat) L.push("✓ मूलभूत जुळवणी समाधानकारक. इतर तपशील (शिक्षण, अपेक्षा, कुटुंब वातावरण) पडताळून पुढे जा.");
  else L.push("जात/उपजात भिन्न — आधुनिक दृष्टिकोनातून ठीक, पण दोन्ही कुटुंबांची मानसिकता तपासा.");
  L.push("\n**४. चौकशीचा मार्ग:**");
  if (commons.length > 0) {
    const top = commons[0];
    L.push(top.name + " यांच्याशी (किंवा त्यांच्या कुटुंबियांशी) प्रथम संपर्क साधा — हे दोन्ही कुटुंबांना ओळखतात आणि स्वभाव, आर्थिक स्थिती, कुटुंब वातावरण याबद्दल खात्रीशीर माहिती देऊ शकतात." + (top.gaonA || top.gaonB ? " पत्ता: " + (top.gaonA || top.gaonB) + (top.pincodeA || top.pincodeB ? " (पिन " + (top.pincodeA || top.pincodeB) + ")" : "") + "." : ""));
  } else {
    L.push("समान जात-समाजाच्या ज्येष्ठांकडून, गाव-पंचायतीच्या प्रमुखांकडून, किंवा कुलदैवत मंदिराच्या पुजाऱ्यांकडून चौकशी करा.");
  }
  L.push("\n**एकूण जुळवणी गुण:** " + score + "/100");
  return L.join("\n");
};
const fetchVillage = async (pin) => {
  if (!pin || pin.length !== 6) return null;
  if (PIN_CACHE[pin] !== undefined) return PIN_CACHE[pin];
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 80,
        messages: [{
          role: "user",
          content:
            "What Indian post office/village does PIN code " + pin +
            " belong to? Respond in this EXACT format with NO other text: " +
            "VillageName, TalukaName, DistrictName " +
            "(use Marathi/Devanagari script for places in Maharashtra). " +
            "If you don't know this PIN, respond with exactly: UNKNOWN"
        }]
      })
    });
    if (!res.ok) throw new Error("API " + res.status);
    const data = await res.json();
    const text = (data.content || []).map((c) => c.text || "").join("").trim();
    if (text && !text.toUpperCase().includes("UNKNOWN") && text.length < 120) {
      PIN_CACHE[pin] = text;
      return text;
    }
    PIN_CACHE[pin] = null;
  } catch (e) {
    console.error("Pin lookup failed for", pin, e);
  }
  return null;
};

const loadProfiles = async () => {
  // Primary: window.storage (shared)
  if (hasStorage()) {
    try {
      const r = await window.storage.list("profile:", true);
      if (r && r.keys && r.keys.length > 0) {
        const out = [];
        for (const k of r.keys) {
          try {
            const v = await window.storage.get(k, true);
            if (v && v.value) out.push(JSON.parse(v.value));
          } catch (e) {}
        }
        if (out.length > 0) return out;
      }
    } catch (e) {}
  }
  // Fallback: localStorage
  try {
    if (window.localStorage) {
      const raw = window.localStorage.getItem("vivah_profiles");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.length > 0) return parsed;
      }
    }
  } catch (e) {}
  // Final: return empty — SEED_PROFILES merged in App useEffect
  return [];
};

const saveProfile = async (p) => {
  if (!hasStorage()) return;
  try {
    await window.storage.set("profile:" + p.id, JSON.stringify(p), true);
  } catch (e) {
    console.error("Save failed", e);
  }
};

const deleteProfile = async (id) => {
  if (!hasStorage()) return;
  try {
    await window.storage.delete("profile:" + id, true);
  } catch (e) {}
};


// =================================================================
// MASTER DATA — जात / उपजात / कुलदैवत / गोत्र / स्थान
// =================================================================
const CASTES = [
  "मराठा", "ब्राह्मण", "कुणबी", "माळी", "धनगर", "वंजारी", "आगरी", "कोळी",
  "सोनार", "शिंपी", "सुतार", "लोहार", "कुंभार", "न्हावी", "तेली", "वाणी",
  "भंडारी", "कोष्टी", "रामोशी", "भिल्ल", "गोंड", "जैन", "लिंगायत",
  "गुजराती", "सिंधी", "मुस्लिम", "ख्रिश्चन", "बौद्ध"
];

const SUBCASTES = {
  "मराठा": ["९६ कुळी मराठा", "कुणबी मराठा", "देशस्थ मराठा", "कोकणस्थ मराठा", "पाटील", "देशमुख", "भोसले", "शिंदे", "जाधव", "गायकवाड", "पवार", "मोरे", "सावंत", "साळुंखे", "घाटगे", "निंबाळकर"],
  "ब्राह्मण": ["देशस्थ ऋग्वेदी", "देशस्थ यजुर्वेदी", "कोकणस्थ (चित्पावन)", "कऱ्हाडे", "गौड सारस्वत", "देवरुखे", "पाली", "मध्यांदिन", "त्रिगर्त"],
  "कुणबी": ["तिरळे कुणबी", "लेवा कुणबी", "मराठा कुणबी", "खैरी कुणबी", "धनोजे कुणबी", "लोणारी कुणबी"],
  "माळी": ["फुलमाळी", "जिरे माळी", "कोष्टी माळी", "लिंगायत माळी", "कानिफनाथ माळी"],
  "धनगर": ["हाटकर धनगर", "कनडी धनगर", "गाडरिया धनगर", "अहीर धनगर", "खुटेकर धनगर", "वराडी धनगर"],
  "वंजारी": ["लाडवंजारी", "मथुरा वंजारी", "चारण वंजारी"],
  "आगरी": ["शुद्ध आगरी", "सोमवंशी आगरी", "वरप आगरी"],
  "कोळी": ["सोन कोळी", "मांगेला कोळी", "महादेव कोळी", "ख्रिश्चन कोळी", "टोकरे कोळी"],
  "सोनार": ["दैवज्ञ सोनार", "अहिर सोनार", "कोकणी सोनार"],
  "लिंगायत": ["पंचमसाली", "वीरशैव", "जंगम", "बणजिग"],
  "जैन": ["दिगंबर", "श्वेतांबर", "स्थानकवासी", "तेरापंथी"]
};

const KULDAIVATS = [
  "खंडोबा (जेजुरी)", "तुळजाभवानी (तुळजापूर)", "महालक्ष्मी (कोल्हापूर)",
  "विठ्ठल-रखुमाई (पंढरपूर)", "रेणुका माता (माहूर)", "ज्योतिबा (वाडी रत्नागिरी)",
  "एकवीरा देवी (कार्ला)", "सप्तश्रुंगी (वणी)", "भवानी माता",
  "गणपती (अष्टविनायक)", "दत्तगुरू (नरसोबाची वाडी)", "विठोबा",
  "महादेव", "मारुती", "अंबाबाई", "नवनाथ", "काळुबाई", "म्हसोबा",
  "वेताळ", "भैरोबा", "खंडेराय", "बहिरोबा", "जरीमरीआई", "येडाई देवी",
  "त्र्यंबकेश्वर", "भीमाशंकर", "घृष्णेश्वर", "साईबाबा (शिर्डी)",
  "गजानन महाराज (शेगाव)", "स्वामी समर्थ (अक्कलकोट)", "बालाजी (तिरुपती)"
];

const GOTRAS = {
  "ब्राह्मण": ["भारद्वाज", "कश्यप", "गौतम", "वसिष्ठ", "विश्वामित्र", "अत्री", "जमदग्नी", "अगस्ती", "कौंडिण्य", "वत्स", "शांडिल्य", "गर्ग", "कौशिक", "पुलस्त्य", "अंगिरस", "भृगू", "मुद्गल", "कात्यायन", "हरितस"],
  "मराठा": ["शिवगण देवक", "वसिष्ठ देवक", "कश्यप देवक", "भारद्वाज देवक", "उंबर देवक", "रुई देवक", "साळुंखी देवक", "कळंब देवक", "वड देवक", "पिंपळ देवक", "कमळ देवक"],
  "_default": ["भारद्वाज", "कश्यप", "गौतम", "वसिष्ठ", "अत्री", "उंबर देवक", "रुई देवक", "देवक नाही"]
};

const LOCATIONS = {
  "महाराष्ट्र": {
    "पुणे": ["हवेली", "मुळशी", "मावळ", "खेड", "जुन्नर", "आंबेगाव", "शिरूर", "बारामती", "इंदापूर", "दौंड", "पुरंदर", "भोर", "वेल्हे"],
    "सातारा": ["सातारा", "कोरेगाव", "खटाव", "माण", "फलटण", "खंडाळा", "वाई", "महाबळेश्वर", "जावळी", "पाटण", "कराड"],
    "सांगली": ["मिरज", "तासगाव", "कवठेमहांकाळ", "जत", "आटपाडी", "खानापूर", "वाळवा", "शिराळा", "कडेगाव", "पलूस"],
    "कोल्हापूर": ["करवीर", "कागल", "गडहिंग्लज", "चंदगड", "राधानगरी", "भुदरगड", "आजरा", "गगनबावडा", "पन्हाळा", "शाहूवाडी", "हातकणंगले", "शिरोळ"],
    "सोलापूर": ["सोलापूर उत्तर", "सोलापूर दक्षिण", "अक्कलकोट", "बार्शी", "पंढरपूर", "मंगळवेढा", "सांगोले", "माळशिरस", "करमाळा", "माढा", "मोहोळ"],
    "अहमदनगर": ["नगर", "श्रीगोंदा", "पारनेर", "पाथर्डी", "शेवगाव", "नेवासा", "राहुरी", "संगमनेर", "अकोले", "कोपरगाव", "श्रीरामपूर", "राहाता", "कर्जत", "जामखेड"],
    "नाशिक": ["नाशिक", "इगतपुरी", "त्र्यंबकेश्वर", "दिंडोरी", "पेठ", "सुरगाणा", "कळवण", "देवळा", "मालेगाव", "नांदगाव", "चांदवड", "येवला", "निफाड", "सिन्नर", "बागलाण"],
    "औरंगाबाद (छ. संभाजीनगर)": ["औरंगाबाद", "गंगापूर", "वैजापूर", "सिल्लोड", "सोयगाव", "कन्नड", "खुलताबाद", "पैठण", "फुलंब्री"],
    "ठाणे": ["ठाणे", "कल्याण", "उल्हासनगर", "अंबरनाथ", "मुरबाड", "शहापूर", "भिवंडी"],
    "रायगड": ["अलिबाग", "पेण", "मुरुड", "पनवेल", "कर्जत", "खालापूर", "उरण", "रोहा", "महाड", "पोलादपूर", "श्रीवर्धन", "माणगाव"],
    "रत्नागिरी": ["रत्नागिरी", "संगमेश्वर", "लांजा", "राजापूर", "खेड", "दापोली", "मंडणगड", "गुहागर", "चिपळूण"],
    "सिंधुदुर्ग": ["कुडाळ", "कणकवली", "मालवण", "वेंगुर्ला", "सावंतवाडी", "देवगड", "वैभववाडी", "दोडामार्ग"],
    "नागपूर": ["नागपूर ग्रामीण", "नागपूर शहर", "कामठी", "हिंगणा", "रामटेक", "सावनेर", "कळमेश्वर", "उमरेड", "नरखेड", "काटोल"],
    "लातूर": ["लातूर", "औसा", "रेणापूर", "उदगीर", "अहमदपूर", "चाकूर", "निलंगा", "देवणी"],
    "नांदेड": ["नांदेड", "अर्धापूर", "मुदखेड", "लोहा", "कंधार", "बिलोली", "देगलूर", "मुखेड", "हदगाव", "भोकर"],
    "बीड": ["बीड", "गेवराई", "अंबेजोगाई", "केज", "धारुर", "माजलगाव", "परळी", "पाटोदा", "आष्टी"],
    "जळगाव": ["जळगाव", "भुसावळ", "अमळनेर", "चाळीसगाव", "चोपडा", "एरंडोल", "जामनेर", "पाचोरा", "रावेर", "यावल", "पारोळा"],
    "अमरावती": ["अमरावती", "अचलपूर", "अंजनगाव", "चांदूर रेल्वे", "दर्यापूर", "धामणगाव", "मोर्शी", "वरुड", "तिवसा", "नांदगाव", "धारणी"],
    "यवतमाळ": ["यवतमाळ", "बाभुळगाव", "कळंब", "दारव्हा", "दिग्रस", "नेर", "पुसद", "उमरखेड", "महागाव", "घाटंजी", "केळापूर", "राळेगाव", "मारेगाव", "वणी", "झरी जामणी", "आर्णी"],
    "मुंबई शहर": ["कुलाबा", "फोर्ट", "गिरगाव", "ग्रांट रोड", "माहीम", "वरळी"],
    "मुंबई उपनगर": ["अंधेरी", "बोरीवली", "कुर्ला", "गोरेगाव", "मुलुंड", "कांदिवली", "दहिसर", "जोगेश्वरी"]
  },
  "कर्नाटक": {
    "बेळगाव": ["बेळगाव", "खानापूर", "हुक्केरी", "गोकाक", "रायबाग", "अथणी", "चिकोडी"],
    "विजापूर": ["विजापूर", "इंडी", "सिंदगी", "बागेवाडी"],
    "गुलबर्गा": ["गुलबर्गा", "अफजलपूर", "जेवर्गी", "चित्तापूर"]
  },
  "गुजरात": {
    "अहमदाबाद": ["अहमदाबाद शहर", "धोलका", "विरमगाम", "साणंद"],
    "सूरत": ["सूरत शहर", "ओलपाड", "चोरयासी", "बारडोली"]
  },
  "गोवा": {
    "उत्तर गोवा": ["पणजी", "बार्देझ", "बिचोलीम", "पेरनेम"],
    "दक्षिण गोवा": ["मडगाव", "साळसेत", "कानाकोणा", "केपे"]
  },
  "तेलंगणा": {
    "हैदराबाद": ["हैदराबाद", "सिकंदराबाद"],
    "निजामाबाद": ["निजामाबाद", "बोधन", "आर्मूर"]
  },
  "मध्य प्रदेश": {
    "इंदूर": ["इंदूर", "महू", "देपालपूर", "सांवेर"],
    "भोपाळ": ["भोपाळ", "बैरसिया", "हुजूर"]
  }
};

// =================================================================
// SEED DATA — २४ नमुना स्थळे + १२ नियोजित नातेसंबंध जोड्या
// =================================================================
const _r = (n, g, p) => ({ name: n, gaon: g || "", pincode: p || "" });
const _avatar = (name, gender) => {
  const s = (name || "?").trim();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  const isBoy = gender === "मुलगा";
  const c1 = "hsl(" + hue + "," + (isBoy ? "45%,32%" : "55%,42%") + ")";
  const c2 = "hsl(" + ((hue + 35) % 360) + "," + (isBoy ? "55%,20%" : "65%,30%") + ")";
  const accent = isBoy ? "#c9a227" : "#fde8d0";
  const sym = isBoy ? "%E2%99%82" : "%E2%99%80"; // pre-encoded ♂ / ♀
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
    '<rect width="200" height="200" fill="' + c1 + '"/>' +
    '<rect width="200" height="100" fill="' + c2 + '" opacity="0.55"/>' +
    '<circle cx="50" cy="50" r="65" fill="white" opacity="0.10"/>' +
    '<circle cx="165" cy="170" r="45" fill="' + accent + '" opacity="0.18"/>' +
    '<text x="100" y="138" font-size="100" fill="white" text-anchor="middle" font-family="sans-serif" font-weight="bold" opacity="0.92">SYM</text>' +
    '</svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg).replace("SYM", sym);
};
const _processPhoto = (file, cb) => {
  if (!file) return;
  const r = new FileReader();
  r.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const max = 400;
      let w = img.width, h = img.height;
      if (w > h && w > max) { h = h * max / w; w = max; }
      else if (h > max) { w = w * max / h; h = max; }
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      cb(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.src = ev.target.result;
  };
  r.readAsDataURL(file);
};
const _seed = (idx, f) => ({
  id: "seed_" + String(idx).padStart(2, "0"),
  createdAt: new Date(2026, 3, 30 - idx).toISOString(),
  state: "महाराष्ट्र",
  kuldaivat: "खंडोबा (जेजुरी)",
  upjaat: "९६ कुळी मराठा",
  jaat: "मराठा",
  height: "", contact: "", notes: "", taluka: "",
  ajobaName: "", ajobaGaav: "", ajobaPin: "",
  fatherSisters: [], fatherBrothers: [], fatherBrothersWives: [],
  motherSisters: [], motherBrothers: [],
  motherFatherName: "", motherName: "",
  motherMulGaav: "", motherMulGaavPin: "",
  education: "", occupation: "",
  ...f,
  mulGaav: f.village ? f.village + ", " + (f.taluka || f.district) + ", " + (f.district || "") + ", महाराष्ट्र" : "",
  photo: f.photo || _avatar(f.name, f.gender),
  email: f.email || ("user" + String(idx).padStart(2, "0") + "@gmail.com"),
  contact: f.contact || ("+91 9" + String((876543210 + idx * 99173) % 1000000000).padStart(9, "0")),
});

const SEED_PROFILES = [
  // === 12 BOYS — each shares ONE relative with the corresponding girl below ===
  _seed(1, { name:"रामेश्वर विठ्ठल पाटील", gender:"मुलगा", age:"27", education:"B.E. Computer", occupation:"सॉफ्टवेअर इंजिनिअर", gotra:"भोसले",
    district:"पुणे", taluka:"हवेली", village:"वडगाव", mulGaavPin:"412210",
    ajobaName:"रामचंद्र दादोबा पाटील", ajobaGaav:"वडगाव", ajobaPin:"412210", fatherName:"विठ्ठल रामचंद्र पाटील",
    fatherSisters:[_r("माधुरी शेळके","बारामती","413102")],
    fatherBrothers:[_r("रमेश दादोबा पाटील","वडगाव","412210")], // ← S1
    motherMulGaav:"सातारा", motherMulGaavPin:"415001", motherFatherName:"नंदकिशोर जाधव", motherName:"लीला जाधव",
    motherBrothers:[_r("अमर जाधव","सातारा","415001")] }),

  _seed(2, { name:"सुरेश गोविंद देशमुख", gender:"मुलगा", age:"29", education:"M.B.A.", occupation:"बँक मॅनेजर", gotra:"जाधव",
    district:"सातारा", taluka:"कऱ्हाड", village:"कऱ्हाड", mulGaavPin:"415110",
    ajobaName:"गोपाळ नारायण देशमुख", ajobaGaav:"कऱ्हाड", ajobaPin:"415110", fatherName:"गोविंद गोपाळ देशमुख",
    fatherSisters:[_r("सुनीता गोविंद देशमुख","कऱ्हाड","415110")], // ← S2 (her पुनर्विवाह सासर name)
    fatherBrothers:[_r("शंकर गोपाळ देशमुख","कऱ्हाड","415110")],
    motherMulGaav:"सांगली", motherMulGaavPin:"416416", motherFatherName:"तानाजी पवार", motherName:"सरस्वती पवार",
    motherBrothers:[_r("अरुण पवार","सांगली","416416")] }),

  _seed(3, { name:"संदीप रमाकांत मोरे", gender:"मुलगा", age:"28", education:"B.Tech Mechanical", occupation:"उत्पादन व्यवस्थापक", gotra:"पवार",
    district:"सातारा", taluka:"सातारा", village:"सातारा", mulGaavPin:"415001",
    ajobaName:"हरीबा बबन मोरे", ajobaGaav:"सातारा", ajobaPin:"415001", fatherName:"रमाकांत हरीबा मोरे",
    fatherSisters:[_r("विमल कुलकर्णी","कोल्हापूर","416001")],
    fatherBrothers:[_r("विजय हरीबा मोरे","सातारा","415001")],
    motherMulGaav:"पुणे", motherMulGaavPin:"411038", motherFatherName:"हरी जाधव", motherName:"सुलभा जाधव",
    motherBrothers:[_r("गणेश हरी जाधव","पुणे","411038")] }), // ← S3

  _seed(4, { name:"विकास भाऊसाहेब घाडगे", gender:"मुलगा", age:"30", education:"M.Sc. Agri", occupation:"शेती व्यवसाय", gotra:"शिंदे",
    district:"सोलापूर", taluka:"पंढरपूर", village:"पंढरपूर", mulGaavPin:"413304",
    ajobaName:"नामदेव विठोबा घाडगे", ajobaGaav:"पंढरपूर", ajobaPin:"413304", fatherName:"भाऊसाहेब नामदेव घाडगे",
    fatherSisters:[_r("शोभा बागडे","सांगोले","413307")],
    fatherBrothers:[_r("दादासाहेब नामदेव घाडगे","पंढरपूर","413304")],
    fatherBrothersWives:[_r("मीना मोरे","सातारा","415001")], // ← S4 (दादासाहेब's wife's माहेरचे नाव)
    motherMulGaav:"बार्शी", motherMulGaavPin:"413411", motherFatherName:"बाबुराव शेळके", motherName:"कलावती शेळके",
    motherBrothers:[_r("नंदू शेळके","बार्शी","413411")] }),

  _seed(5, { name:"प्रशांत दिनकर भोसले", gender:"मुलगा", age:"26", education:"B.E. Civil", occupation:"बांधकाम व्यावसायिक", gotra:"मोरे",
    district:"कोल्हापूर", taluka:"करवीर", village:"कोल्हापूर", mulGaavPin:"416001",
    ajobaName:"शिवाजी दिनकर भोसले", ajobaGaav:"कोल्हापूर", ajobaPin:"416001", fatherName:"दिनकर शिवाजी भोसले",
    fatherSisters:[_r("राजश्री पाटील","गडहिंग्लज","416502")],
    fatherBrothers:[_r("विकास नामदेव शिंदे","सांगली","416416")], // ← S5 (असे शेजारी समजल्या जाणारे)
    motherMulGaav:"इचलकरंजी", motherMulGaavPin:"416115", motherFatherName:"बाळासाहेब पाटील", motherName:"शकुंतला पाटील",
    motherBrothers:[_r("रवींद्र पाटील","इचलकरंजी","416115")] }),

  _seed(6, { name:"महेश ज्ञानेश्वर सावंत", gender:"मुलगा", age:"31", education:"M.D. Medicine", occupation:"डॉक्टर", gotra:"घाटगे",
    district:"रत्नागिरी", taluka:"रत्नागिरी", village:"रत्नागिरी", mulGaavPin:"415612",
    ajobaName:"दत्तात्रय बाळकृष्ण सावंत", ajobaGaav:"रत्नागिरी", ajobaPin:"415612", fatherName:"ज्ञानेश्वर दत्तात्रय सावंत",
    fatherSisters:[_r("लता दत्तात्रय पवार","कोल्हापूर","416001")], // ← S6 (माहेर सावंत → सासर पवार)
    fatherBrothers:[_r("सुधाकर दत्तात्रय सावंत","रत्नागिरी","415612")],
    motherMulGaav:"चिपळूण", motherMulGaavPin:"415605", motherFatherName:"बाबाजी जोशी", motherName:"उषा जोशी",
    motherBrothers:[_r("शरद जोशी","चिपळूण","415605")] }),

  _seed(7, { name:"अभिजित श्रीकांत जोशी", gender:"मुलगा", age:"28", education:"M.Tech", occupation:"शास्त्रज्ञ (BARC)", gotra:"भारद्वाज",
    jaat:"ब्राह्मण", upjaat:"देशस्थ ऋग्वेदी", kuldaivat:"महालक्ष्मी (कोल्हापूर)",
    district:"पुणे", taluka:"पुणे शहर", village:"पुणे", mulGaavPin:"411004",
    ajobaName:"रामकृष्ण विष्णू जोशी", ajobaGaav:"पुणे", ajobaPin:"411004", fatherName:"श्रीकांत रामकृष्ण जोशी",
    fatherSisters:[_r("प्रतिभा देशपांडे","सांगली","416416")],
    fatherBrothers:[_r("मधुकर रामकृष्ण जोशी","पुणे","411004")],
    motherMulGaav:"नाशिक", motherMulGaavPin:"422001", motherFatherName:"वसंत कुलकर्णी", motherName:"मीरा कुलकर्णी",
    motherBrothers:[_r("दिलीप वसंत कुलकर्णी","नाशिक","422001")] }), // ← S7

  _seed(8, { name:"निखिल अशोक चव्हाण", gender:"मुलगा", age:"29", education:"M.Com C.A.", occupation:"चार्टर्ड अकाउंटंट", gotra:"साळुंखे",
    district:"अहमदनगर", taluka:"नगर", village:"अहमदनगर", mulGaavPin:"414001",
    ajobaName:"बाळासाहेब रामचंद्र चव्हाण", ajobaGaav:"अहमदनगर", ajobaPin:"414001", fatherName:"अशोक बाळासाहेब चव्हाण",
    fatherSisters:[_r("मंगला सूर्यवंशी","श्रीरामपूर","413709")],
    fatherBrothers:[_r("अनिल बाबुराव यादव","अहमदनगर","414001")], // ← S8 (मित्र-शेजारी पाहुणे)
    motherMulGaav:"संगमनेर", motherMulGaavPin:"422605", motherFatherName:"रामभाऊ शेलार", motherName:"नंदा शेलार",
    motherBrothers:[_r("किरण शेलार","संगमनेर","422605")] }),

  _seed(9, { name:"सचिन दत्तात्रय खांडेकर", gender:"मुलगा", age:"30", education:"L.L.B.", occupation:"वकील", gotra:"निंबाळकर",
    district:"सोलापूर", taluka:"सोलापूर उत्तर", village:"सोलापूर", mulGaavPin:"413001",
    ajobaName:"विठ्ठल बबन खांडेकर", ajobaGaav:"सोलापूर", ajobaPin:"413001", fatherName:"दत्तात्रय विठ्ठल खांडेकर",
    fatherSisters:[_r("सरला माने","अक्कलकोट","413216")],
    fatherBrothers:[_r("दिगंबर विठ्ठल खांडेकर","सोलापूर","413001")],
    motherMulGaav:"सोलापूर", motherMulGaavPin:"413001", motherFatherName:"तानाजी कदम", motherName:"उमा कदम",
    motherBrothers:[_r("प्रकाश तानाजी कदम","सोलापूर","413001")] }), // ← S9

  _seed(10, { name:"योगेश रघुनाथ बारगे", gender:"मुलगा", age:"27", education:"B.E. Electrical", occupation:"विद्युत अभियंता", gotra:"गायकवाड",
    district:"औरंगाबाद", taluka:"औरंगाबाद", village:"औरंगाबाद", mulGaavPin:"431001",
    ajobaName:"भीमराव त्र्यंबक बारगे", ajobaGaav:"औरंगाबाद", ajobaPin:"431001", fatherName:"रघुनाथ भीमराव बारगे",
    fatherSisters:[_r("सीमा बारगे-शिंदे","जालना","431203")],
    fatherBrothers:[_r("मारुती भीमराव बारगे","औरंगाबाद","431001")],
    motherMulGaav:"औरंगाबाद", motherMulGaavPin:"431001", motherFatherName:"रघुनाथ शेलार", motherName:"वसुधा रघुनाथ शेलार",
    motherBrothers:[_r("नंदकुमार शेलार","औरंगाबाद","431001")] }), // ← S10 (motherName itself is shared)

  _seed(11, { name:"तेजस माधव कुलकर्णी", gender:"मुलगा", age:"28", education:"M.B.A. Finance", occupation:"फायनान्शियल ॲनालिस्ट", gotra:"कौंडिण्य",
    jaat:"ब्राह्मण", upjaat:"कोकणस्थ (चित्पावन)", kuldaivat:"महालक्ष्मी (कोल्हापूर)",
    district:"पुणे", taluka:"पुणे शहर", village:"पुणे", mulGaavPin:"411030",
    ajobaName:"नारायण विष्णू कुलकर्णी", ajobaGaav:"पुणे", ajobaPin:"411030", fatherName:"माधव नारायण कुलकर्णी",
    fatherSisters:[_r("अरुणा गोखले","रत्नागिरी","415612")],
    fatherBrothers:[_r("रमेश नारायण कुलकर्णी","पुणे","411030")],
    motherMulGaav:"पुणे", motherMulGaavPin:"411005", motherFatherName:"माधव थोरात", motherName:"शुभा थोरात",
    motherBrothers:[_r("सुधीर माधव थोरात","पुणे","411005")] }), // ← S11

  _seed(12, { name:"समर्थ शिवाजी मगर", gender:"मुलगा", age:"31", education:"M.Sc. Physics", occupation:"प्राध्यापक", gotra:"घोरपडे",
    district:"सातारा", taluka:"फलटण", village:"फलटण", mulGaavPin:"415523",
    ajobaName:"लक्ष्मण शिवाजी मगर", ajobaGaav:"फलटण", ajobaPin:"415523", fatherName:"शिवाजी लक्ष्मण मगर",
    fatherSisters:[_r("कुसुम साळुंखे","माण","415508")],
    fatherBrothers:[_r("रवींद्र शंकर निंबाळकर","फलटण","415523")], // ← S12 (शेजारी-गावकर पाहुणे)
    motherMulGaav:"वाई", motherMulGaavPin:"412803", motherFatherName:"बाळासाहेब मोहिते", motherName:"रुक्मिणी मोहिते",
    motherBrothers:[_r("दिनेश मोहिते","वाई","412803")] }),

  // === 12 GIRLS — each shares ONE relative with the corresponding boy above ===
  _seed(13, { name:"सुप्रिया रमाकांत कदम", gender:"मुलगी", age:"24", education:"M.A. English", occupation:"शिक्षिका", gotra:"गायकवाड",
    district:"पुणे", taluka:"मुळशी", village:"पिरंगुट", mulGaavPin:"412115",
    ajobaName:"हनुमंत बबन कदम", ajobaGaav:"पिरंगुट", ajobaPin:"412115", fatherName:"रमाकांत हनुमंत कदम",
    fatherSisters:[_r("शकुंतला कदम-मोरे","सातारा","415001")],
    fatherBrothers:[_r("रामदास हनुमंत कदम","पिरंगुट","412115")],
    motherMulGaav:"वडगाव", motherMulGaavPin:"412210",
    motherFatherName:"रमेश दादोबा पाटील", motherName:"सुजाता पाटील", // ← S1 match (आजोबा-आईकडे)
    motherBrothers:[_r("विजय रमेश पाटील","वडगाव","412210")] }),

  _seed(14, { name:"प्रिया अनंत कुलकर्णी", gender:"मुलगी", age:"25", education:"M.B.B.S.", occupation:"डॉक्टर", gotra:"वत्स",
    jaat:"ब्राह्मण", upjaat:"देशस्थ ऋग्वेदी", kuldaivat:"तुळजाभवानी (तुळजापूर)",
    district:"सातारा", taluka:"कऱ्हाड", village:"कऱ्हाड", mulGaavPin:"415110",
    ajobaName:"विश्वनाथ रामकृष्ण कुलकर्णी", ajobaGaav:"कऱ्हाड", ajobaPin:"415110", fatherName:"अनंत विश्वनाथ कुलकर्णी",
    fatherSisters:[_r("मीरा कुलकर्णी-जोशी","सातारा","415001")],
    fatherBrothers:[_r("प्रकाश विश्वनाथ कुलकर्णी","कऱ्हाड","415110")],
    motherMulGaav:"कऱ्हाड", motherMulGaavPin:"415110", motherFatherName:"बबन देशमुख", motherName:"शारदा देशमुख",
    motherSisters:[_r("सुनीता गोविंद देशमुख","कऱ्हाड","415110")] }), // ← S2 match

  _seed(15, { name:"कविता हरिश्चंद्र जाधव", gender:"मुलगी", age:"23", education:"B.Pharm", occupation:"फार्मासिस्ट", gotra:"सावंत",
    district:"पुणे", taluka:"हवेली", village:"लोणी काळभोर", mulGaavPin:"412201",
    ajobaName:"हरी विठ्ठल जाधव", ajobaGaav:"लोणी काळभोर", ajobaPin:"412201", fatherName:"हरिश्चंद्र हरी जाधव",
    fatherSisters:[_r("कमल जाधव-पाटील","दौंड","413801")],
    fatherBrothers:[_r("गणेश हरी जाधव","पुणे","411038")], // ← S3 match
    motherMulGaav:"मंचर", motherMulGaavPin:"410503", motherFatherName:"नामदेव चव्हाण", motherName:"सरोज चव्हाण",
    motherBrothers:[_r("भालचंद्र चव्हाण","मंचर","410503")] }),

  _seed(16, { name:"पल्लवी सुभाष शिंदे", gender:"मुलगी", age:"24", education:"B.A. Music", occupation:"संगीत शिक्षिका", gotra:"भोसले",
    district:"सोलापूर", taluka:"मंगळवेढा", village:"मंगळवेढा", mulGaavPin:"413305",
    ajobaName:"धोंडिराम विठोबा शिंदे", ajobaGaav:"मंगळवेढा", ajobaPin:"413305", fatherName:"सुभाष धोंडिराम शिंदे",
    fatherSisters:[_r("मीना मोरे","सातारा","415001")], // ← S4 match (atya — same name & gaon)
    fatherBrothers:[_r("रामचंद्र धोंडिराम शिंदे","मंगळवेढा","413305")],
    motherMulGaav:"पंढरपूर", motherMulGaavPin:"413304", motherFatherName:"बाळू देशमुख", motherName:"सुनंदा देशमुख",
    motherBrothers:[_r("किशोर देशमुख","पंढरपूर","413304")] }),

  _seed(17, { name:"रुपाली रवींद्र पाटील", gender:"मुलगी", age:"25", education:"M.Sc. IT", occupation:"डेटा विश्लेषक", gotra:"जाधव",
    district:"सांगली", taluka:"मिरज", village:"मिरज", mulGaavPin:"416410",
    ajobaName:"बबन रामचंद्र पाटील", ajobaGaav:"मिरज", ajobaPin:"416410", fatherName:"रवींद्र बबन पाटील",
    fatherSisters:[_r("शीला पाटील-कदम","कुंडल","415302")],
    fatherBrothers:[_r("अनिल बबन पाटील","मिरज","416410")],
    motherMulGaav:"सांगली", motherMulGaavPin:"416416", motherFatherName:"नामदेव शिंदे", motherName:"वसुधा शिंदे",
    motherBrothers:[_r("विकास नामदेव शिंदे","सांगली","416416")] }), // ← S5 match (मामा)

  _seed(18, { name:"वैशाली रमेश पवार", gender:"मुलगी", age:"26", education:"M.A. Marathi", occupation:"लेखिका / पत्रकार", gotra:"मोहिते",
    district:"कोल्हापूर", taluka:"करवीर", village:"कोल्हापूर", mulGaavPin:"416001",
    ajobaName:"दत्तू बाळकृष्ण पवार", ajobaGaav:"कोल्हापूर", ajobaPin:"416001", fatherName:"रमेश दत्तू पवार",
    fatherSisters:[_r("सुलोचना पवार-जाधव","गारगोटी","416209")],
    fatherBrothers:[_r("नितीन दत्तू पवार","कोल्हापूर","416001")],
    motherMulGaav:"रत्नागिरी", motherMulGaavPin:"415612", motherFatherName:"बाबा सावंत", motherName:"लीला सावंत",
    motherSisters:[_r("लता दत्तात्रय पवार","कोल्हापूर","416001")] }), // ← S6 match (mavshi)

  _seed(19, { name:"मनीषा दीपक देशपांडे", gender:"मुलगी", age:"25", education:"M.Tech CSE", occupation:"AI रिसर्चर (TCS)", gotra:"गर्ग",
    jaat:"ब्राह्मण", upjaat:"देशस्थ यजुर्वेदी", kuldaivat:"महालक्ष्मी (कोल्हापूर)",
    district:"नाशिक", taluka:"नाशिक", village:"नाशिक", mulGaavPin:"422002",
    ajobaName:"विनायक श्रीधर देशपांडे", ajobaGaav:"नाशिक", ajobaPin:"422002", fatherName:"दीपक विनायक देशपांडे",
    fatherSisters:[_r("अरुणा देशपांडे-पाध्ये","पुणे","411038")],
    fatherBrothers:[_r("दिलीप वसंत कुलकर्णी","नाशिक","422001")], // ← S7 match (शेजारी समजले गेलेले काका)
    motherMulGaav:"त्र्यंबकेश्वर", motherMulGaavPin:"422212", motherFatherName:"पंडित जोशी", motherName:"विद्या जोशी",
    motherBrothers:[_r("रवी जोशी","त्र्यंबकेश्वर","422212")] }),

  _seed(20, { name:"स्नेहल नंदकुमार थोरात", gender:"मुलगी", age:"24", education:"B.Ed.", occupation:"शिक्षिका", gotra:"शिंदे",
    district:"अहमदनगर", taluka:"राहुरी", village:"राहुरी", mulGaavPin:"413705",
    ajobaName:"बाबासाहेब रामभाऊ थोरात", ajobaGaav:"राहुरी", ajobaPin:"413705", fatherName:"नंदकुमार बाबासाहेब थोरात",
    fatherSisters:[_r("कल्पना थोरात-सूर्यवंशी","श्रीरामपूर","413709")],
    fatherBrothers:[_r("शिवाजी बाबासाहेब थोरात","राहुरी","413705")],
    motherMulGaav:"अहमदनगर", motherMulGaavPin:"414001", motherFatherName:"बाबुराव यादव", motherName:"शोभा यादव",
    motherBrothers:[_r("अनिल बाबुराव यादव","अहमदनगर","414001")] }), // ← S8 match (mama)

  _seed(21, { name:"भाग्यश्री दिनेश माने", gender:"मुलगी", age:"23", education:"B.Com Banking", occupation:"बँक अधिकारी", gotra:"पवार",
    district:"सोलापूर", taluka:"अक्कलकोट", village:"अक्कलकोट", mulGaavPin:"413216",
    ajobaName:"शामराव बाळू माने", ajobaGaav:"अक्कलकोट", ajobaPin:"413216", fatherName:"दिनेश शामराव माने",
    fatherSisters:[_r("उषा माने-घुगे","दुधनी","413215")],
    fatherBrothers:[_r("प्रकाश तानाजी कदम","सोलापूर","413001")], // ← S9 match (शेजारी-काकाश्रेणीतले)
    motherMulGaav:"सोलापूर", motherMulGaavPin:"413002", motherFatherName:"रामचंद्र शेळके", motherName:"सरला शेळके",
    motherBrothers:[_r("दिगंबर शेळके","सोलापूर","413002")] }),

  _seed(22, { name:"अंजली रमेश सूर्यवंशी", gender:"मुलगी", age:"26", education:"M.A. Sociology", occupation:"समाज सेविका (NGO)", gotra:"भोसले",
    district:"औरंगाबाद", taluka:"पैठण", village:"पैठण", mulGaavPin:"431107",
    ajobaName:"बबन तुकाराम सूर्यवंशी", ajobaGaav:"पैठण", ajobaPin:"431107", fatherName:"रमेश बबन सूर्यवंशी",
    fatherSisters:[_r("वसुधा रघुनाथ शेलार","औरंगाबाद","431001")], // ← S10 match (atya — माहेरचे नाव)
    fatherBrothers:[_r("शिवप्रसाद बबन सूर्यवंशी","पैठण","431107")],
    motherMulGaav:"जालना", motherMulGaavPin:"431203", motherFatherName:"शंकर शिंदे", motherName:"मीना शिंदे",
    motherBrothers:[_r("अरविंद शिंदे","जालना","431203")] }),

  _seed(23, { name:"पूजा सुहास गोखले", gender:"मुलगी", age:"25", education:"M.A. Economics", occupation:"प्राध्यापिका", gotra:"शांडिल्य",
    jaat:"ब्राह्मण", upjaat:"कोकणस्थ (चित्पावन)", kuldaivat:"महालक्ष्मी (कोल्हापूर)",
    district:"पुणे", taluka:"पुणे शहर", village:"कोथरूड", mulGaavPin:"411038",
    ajobaName:"बाळकृष्ण विष्णू गोखले", ajobaGaav:"कोथरूड", ajobaPin:"411038", fatherName:"सुहास बाळकृष्ण गोखले",
    fatherSisters:[_r("लीला गोखले-दीक्षित","सांगली","416416")],
    fatherBrothers:[_r("सुधीर माधव थोरात","पुणे","411005")], // ← S11 match (नातेवाईक-शेजारी)
    motherMulGaav:"पुणे", motherMulGaavPin:"411030", motherFatherName:"विनोद ओक", motherName:"वंदना ओक",
    motherBrothers:[_r("अनिरुद्ध ओक","पुणे","411030")] }),

  _seed(24, { name:"वर्षा प्रवीण मोहिते", gender:"मुलगी", age:"24", education:"B.E. IT", occupation:"वेब डेव्हलपर", gotra:"जाधव",
    district:"सातारा", taluka:"फलटण", village:"फलटण", mulGaavPin:"415523",
    ajobaName:"नामदेव बाबुराव मोहिते", ajobaGaav:"फलटण", ajobaPin:"415523", fatherName:"प्रवीण नामदेव मोहिते",
    fatherSisters:[_r("रंजना मोहिते-पवार","माण","415508")],
    fatherBrothers:[_r("प्रशांत नामदेव मोहिते","फलटण","415523")],
    motherMulGaav:"फलटण", motherMulGaavPin:"415523", motherFatherName:"शंकर निंबाळकर", motherName:"रुक्मिणी निंबाळकर",
    motherBrothers:[_r("रवींद्र शंकर निंबाळकर","फलटण","415523")] }), // ← S12 match (mama)
];

// === Demo expansion — 30 girls + 35 boys for richer dashboard sections ===
// user01 (रामेश्वर पाटील) चे relatives — पहिल्या 15 girls मध्ये एक तरी matching नाव असेल
const _u01Rel = [
  { name: "रमेश दादोबा पाटील", gaon: "वडगाव", pincode: "412210" },
  { name: "विठ्ठल रामचंद्र पाटील", gaon: "वडगाव", pincode: "412210" },
  { name: "रामचंद्र दादोबा पाटील", gaon: "वडगाव", pincode: "412210" },
  { name: "नंदकिशोर जाधव", gaon: "सातारा", pincode: "415001" },
  { name: "अमर जाधव", gaon: "सातारा", pincode: "415001" },
  { name: "माधुरी शेळके", gaon: "बारामती", pincode: "413102" },
  { name: "लीला जाधव", gaon: "सातारा", pincode: "415001" }
];

// Pool data
const _girlData = [
  ["पल्लवी सावंत","साळुंखे","पुणे","हवेली","पुणे","411001"],
  ["रोहिणी मोरे","जाधव","पुणे","मुळशी","मुळशी","412105"],
  ["स्वाती पवार","गायकवाड","सातारा","सातारा","सातारा","415001"],
  ["वैभवी कदम","मोहिते","कोल्हापूर","करवीर","कोल्हापूर","416001"],
  ["श्रद्धा निंबाळकर","भोसले","सातारा","कऱ्हाड","कऱ्हाड","415110"],
  ["रेखा घोरपडे","साळुंखे","पुणे","बारामती","बारामती","413102"],
  ["आरती शिंदे","पवार","सोलापूर","पंढरपूर","पंढरपूर","413304"],
  ["सुनिता जाधव","निंबाळकर","अहमदनगर","नगर","अहमदनगर","414001"],
  ["प्रिया मोरे","कदम","नाशिक","नाशिक","नाशिक","422001"],
  ["वंदना घाटगे","भोसले","सांगली","मिरज","मिरज","416410"],
  ["सीमा भोसले","मोरे","रत्नागिरी","चिपळूण","चिपळूण","415605"],
  ["कविता गायकवाड","जाधव","औरंगाबाद","पैठण","पैठण","431107"],
  ["मनिषा पाटील","साळुंखे","सोलापूर","सोलापूर उत्तर","सोलापूर","413001"],
  ["शीला सावंत","पवार","पुणे","दौंड","दौंड","413801"],
  ["प्रतिभा कदम","भोसले","सातारा","वाई","वाई","412803"],
  ["रुपा देशमुख","जाधव","लातूर","लातूर","लातूर","413512"],
  ["सुप्रिया खांडेकर","शिंदे","बीड","बीड","बीड","431122"],
  ["अनिता पवार","निंबाळकर","परभणी","परभणी","परभणी","431401"],
  ["जयश्री मोरे","गायकवाड","जळगाव","जळगाव","जळगाव","425001"],
  ["गायत्री शिंदे","पवार","धुळे","धुळे","धुळे","424001"],
  ["सुजाता भोसले","साळुंखे","अकोला","अकोला","अकोला","444001"],
  ["मीरा कुलकर्णी","भारद्वाज","नागपूर","नागपूर","नागपूर","440001"],
  ["राधा देशपांडे","कौंडिण्य","पुणे","पुणे शहर","पुणे","411005"],
  ["शैला यादव","मोरे","नाशिक","मालेगाव","मालेगाव","423203"],
  ["सरोज खांडेकर","कदम","अमरावती","अमरावती","अमरावती","444601"],
  ["वनिता पाटील","जाधव","सिंधुदुर्ग","कुडाळ","कुडाळ","416520"],
  ["भारती सूर्यवंशी","शिंदे","नांदेड","नांदेड","नांदेड","431601"],
  ["हेमा गायकवाड","पवार","रायगड","अलिबाग","अलिबाग","402201"],
  ["चित्रा शेळके","भोसले","पुणे","खेड","खेड","410505"],
  ["सरस्वती मगर","निंबाळकर","सातारा","खटाव","खटाव","415501"]
];

const _boyData = [
  ["राजेश पवार","साळुंखे","पुणे","हवेली","पुणे","411001"],
  ["दिलीप मोरे","भोसले","सातारा","सातारा","सातारा","415001"],
  ["अनिल कदम","जाधव","कोल्हापूर","करवीर","कोल्हापूर","416001"],
  ["विनोद शिंदे","गायकवाड","सोलापूर","पंढरपूर","पंढरपूर","413304"],
  ["रवींद्र पाटील","मोहिते","पुणे","बारामती","बारामती","413102"],
  ["अजय जाधव","निंबाळकर","नाशिक","नाशिक","नाशिक","422001"],
  ["अमित गायकवाड","भोसले","सांगली","मिरज","मिरज","416410"],
  ["सुनील भोसले","शिंदे","रत्नागिरी","रत्नागिरी","रत्नागिरी","415612"],
  ["प्रशांत मोरे","पवार","औरंगाबाद","औरंगाबाद","औरंगाबाद","431001"],
  ["हर्षद घोरपडे","कदम","सोलापूर","सोलापूर उत्तर","सोलापूर","413001"],
  ["नितीन घाटगे","साळुंखे","सातारा","कऱ्हाड","कऱ्हाड","415110"],
  ["चेतन कुलकर्णी","भारद्वाज","पुणे","पुणे शहर","पुणे","411005"],
  ["सचिन देशपांडे","गर्ग","नागपूर","नागपूर","नागपूर","440001"],
  ["गौरव सावंत","जाधव","रायगड","अलिबाग","अलिबाग","402201"],
  ["यशवंत यादव","मोरे","अहमदनगर","नगर","अहमदनगर","414001"],
  ["संदीप खांडेकर","शिंदे","लातूर","लातूर","लातूर","413512"],
  ["किरण मगर","निंबाळकर","सातारा","फलटण","फलटण","415523"],
  ["मनोज शेळके","गायकवाड","पुणे","खेड","खेड","410505"],
  ["भालचंद्र चव्हाण","पवार","नाशिक","मालेगाव","मालेगाव","423203"],
  ["स्वप्निल जाधव","भोसले","पुणे","मुळशी","मुळशी","412105"],
  ["वैभव पाटील","कदम","कोल्हापूर","गडहिंग्लज","गडहिंग्लज","416502"],
  ["आदित्य देशमुख","शिंदे","नांदेड","नांदेड","नांदेड","431601"],
  ["समीर सूर्यवंशी","जाधव","धुळे","धुळे","धुळे","424001"],
  ["रोहित कुलकर्णी","कौंडिण्य","पुणे","कोथरूड","कोथरूड","411038"],
  ["अंकित जोशी","वत्स","रत्नागिरी","चिपळूण","चिपळूण","415605"],
  ["ओंकार थोरात","साळुंखे","अहमदनगर","राहुरी","राहुरी","413705"],
  ["तुषार मोहिते","जाधव","सातारा","माण","माण","415508"],
  ["अनिकेत निंबाळकर","भोसले","सातारा","वाई","वाई","412803"],
  ["साईनाथ बारगे","मोरे","औरंगाबाद","पैठण","पैठण","431107"],
  ["सिद्धार्थ शेलार","गायकवाड","अहमदनगर","संगमनेर","संगमनेर","422605"],
  ["सुहास गोखले","शांडिल्य","पुणे","पुणे शहर","कोथरूड","411038"],
  ["जगदीश पाटील","साळुंखे","सांगली","कुंडल","कुंडल","415302"],
  ["कुणाल सावंत","शिंदे","सिंधुदुर्ग","कुडाळ","कुडाळ","416520"],
  ["गणेश पाटील","पवार","लातूर","लातूर","लातूर","413512"],
  ["शेखर देशपांडे","भारद्वाज","नाशिक","त्र्यंबकेश्वर","त्र्यंबकेश्वर","422212"]
];

const EXTRA_SEEDS = [];
let _eidx = 25;
// 30 girls: first 15 share a relative with user01 (for network matches)
_girlData.forEach((g, i) => {
  const [name, gotra, district, taluka, village, pin] = g;
  const isNetMatch = i < 15;
  const rel = isNetMatch ? _u01Rel[i % _u01Rel.length] : null;
  EXTRA_SEEDS.push(_seed(_eidx++, {
    name, gender: "मुलगी",
    age: String(22 + (i % 7)),
    education: ["M.A.", "B.Ed.", "B.Pharm", "M.Sc. IT", "B.Com", "M.B.B.S.", "M.A. Sociology"][i % 7],
    occupation: ["शिक्षिका", "बँक अधिकारी", "डॉक्टर", "वकील", "गृहिणी", "IT अभियंता", "समाजसेविका"][i % 7],
    gotra, district, taluka, village, mulGaavPin: pin,
    fatherName: name.split(" ").slice(-1)[0].replace(/$/, "राव"),
    fatherSisters: [_r(name.split(" ").slice(-1)[0].replace(/$/, "ताई") + " पवार", "कोल्हापूर", "416001")],
    fatherBrothers: [_r(name.split(" ").slice(-1)[0].replace(/$/, "काका"), village, pin)],
    motherMulGaav: rel ? rel.gaon : "नाशिक",
    motherMulGaavPin: rel ? rel.pincode : "422001",
    motherFatherName: rel ? rel.name : "X जाधव",
    motherName: rel ? "सुजाता " + rel.name.split(" ").slice(-1)[0] : "X जाधव",
    motherBrothers: [_r(rel ? "विजय " + rel.name.split(" ").slice(-1)[0] : "अनिल जाधव", rel ? rel.gaon : "नाशिक", rel ? rel.pincode : "422001")]
  }));
});

// 35 boys (so total opposite-gender for any girl logged in is also rich)
_boyData.forEach((b, i) => {
  const [name, gotra, district, taluka, village, pin] = b;
  EXTRA_SEEDS.push(_seed(_eidx++, {
    name, gender: "मुलगा",
    age: String(25 + (i % 8)),
    education: ["B.E. Computer", "M.Tech", "M.B.A.", "C.A.", "MBBS", "B.E. Civil", "L.L.B.", "M.Sc."][i % 8],
    occupation: ["सॉफ्टवेअर इंजिनिअर", "व्यवस्थापक", "उद्योजक", "चार्टर्ड अकाउंटंट", "डॉक्टर", "अभियंता", "वकील", "बँकर"][i % 8],
    gotra, district, taluka, village, mulGaavPin: pin,
    fatherName: name.split(" ").slice(-1)[0] + "राव",
    fatherBrothers: [_r(name.split(" ").slice(-1)[0] + "मामा", village, pin)],
    motherMulGaav: "नाशिक", motherMulGaavPin: "422001",
    motherFatherName: "X मामा",
    motherName: "सरला " + name.split(" ").slice(-1)[0],
    motherBrothers: [_r("रवी जाधव", "नाशिक", "422001")]
  }));
});

// Append to main SEED_PROFILES
SEED_PROFILES.push(...EXTRA_SEEDS);

// === Demo Interest Graph (for user01 sign-in experience) ===
// user01 → likes 30 girls; 35 girls like user01; 30 are mutual
const _buildSeedInterests = (allProfiles) => {
  const me = allProfiles.find((p) => (p.email || "").toLowerCase() === "user01@gmail.com");
  if (!me) return {};
  const girls = allProfiles.filter((p) => p.gender === "मुलगी" && p.id !== me.id);
  if (girls.length === 0) return {};
  const myLikes = girls.slice(0, 30).map((p) => p.id);
  const graph = { "user01@gmail.com": myLikes };
  // 30 mutual (first 30) + 5 one-sided (next 5) = 35 girls like user01
  girls.slice(0, 35).forEach((g) => {
    if (!g.email) return;
    graph[g.email] = graph[g.email] || [];
    if (!graph[g.email].includes(me.id)) graph[g.email].push(me.id);
  });
  return graph;
};

// =================================================================
// REUSABLE SEARCHABLE SELECT — एकच कंपोनेंट सर्व ड्रॉपडाउनसाठी
// =================================================================
function SearchableSelect({ label, value, options, onChange, placeholder, allowCustom = true, disabled, icon }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [customValue, setCustomValue] = useState("");
  const filtered = (options || []).filter((o) =>
    o.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-wider text-amber-900/80 font-semibold flex items-center gap-1">
        {icon} {label}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen(true)}
        className="w-full mt-1 px-3 py-2 bg-amber-50/50 border border-amber-700/30 rounded text-sm text-left flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed hover:bg-amber-50"
      >
        <span className={value ? "text-amber-950" : "text-amber-700/50"}>
          {value || placeholder || "निवडा..."}
        </span>
        <ChevronRight size={14} className="text-amber-700/50 rotate-90 flex-shrink-0" />
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-3"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-lg w-full max-w-md max-h-[75vh] flex flex-col border-2 border-amber-700/30 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-amber-700/20 flex items-center gap-2 bg-amber-50">
              <Search size={14} className="text-amber-700 flex-shrink-0" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="शोधा..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button onClick={() => setOpen(false)} className="text-amber-700">
                <X size={16} />
              </button>
            </div>
            <div className="overflow-y-auto flex-1">
              {filtered.length === 0 && (
                <div className="p-4 text-center text-xs text-amber-700/70">
                  {options.length === 0 ? "आधी मागील पर्याय निवडा" : "जुळणारे नाही"}
                </div>
              )}
              {filtered.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => {
                    onChange(o);
                    setOpen(false);
                    setSearch("");
                  }}
                  className={
                    "w-full text-left px-4 py-2.5 text-sm hover:bg-amber-50 border-b border-amber-700/10 " +
                    (value === o ? "bg-amber-100 font-bold text-red-900" : "text-amber-950")
                  }
                >
                  {o}
                </button>
              ))}
            </div>
            {allowCustom && (
              <div className="p-3 border-t border-amber-700/20 bg-amber-50/50">
                <p className="text-[10px] text-amber-800 mb-1.5">
                  यादीत नसल्यास स्वतः टाइप करा:
                </p>
                <div className="flex gap-2">
                  <input
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    placeholder="नवीन नोंद"
                    className="flex-1 px-2 py-1.5 border border-amber-700/30 rounded text-sm bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customValue.trim()) {
                        onChange(customValue.trim());
                        setOpen(false);
                        setCustomValue("");
                        setSearch("");
                      }
                    }}
                    className="px-3 bg-red-900 text-amber-50 rounded text-xs font-semibold"
                  >
                    वापरा
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </label>
  );
}

function AdminPanel({ profiles, interestGraph, unlockGraph, onSignOut, fees, setFees }) {
  const [tab, setTab] = useState("dashboard");
  const [employees, setEmployees] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [settings, setSettings] = useState({
    companyName: "विवाह जोडणी सर्व्हिसेस",
    gstin: "27ABCDE1234F1Z5",
    hsn: HSN_MATRIMONIAL,
    state: "महाराष्ट्र",
    address: "बारामती, पुणे"
  });
  const [editingFee, setEditingFee] = useState(false);
  const [feeInput, setFeeInput] = useState(String(fees.unlockFee || 99));
  const [newEmp, setNewEmp] = useState({ name: "", email: "", role: "support" });

  useEffect(() => {
    (async () => {
      const e = await _loadAdmin("employees");
      const t = await _loadAdmin("transactions");
      const s = await _loadAdmin("settings");
      if (e) setEmployees(e);
      if (t) setTransactions(t);
      if (s) setSettings({ ...settings, ...s });
    })();
  }, []);

  // === Computed accounting metrics ===
  const metrics = useMemo(() => {
    const totalRevenue = transactions.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const totalTxns = transactions.length;
    const last30 = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const monthRevenue = transactions.filter((t) => t.timestamp >= last30).reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const monthTxns = transactions.filter((t) => t.timestamp >= last30).length;
    const totalGST = computeGST(totalRevenue);
    const monthGST = computeGST(monthRevenue);
    const uniqueUsers = new Set(transactions.map((t) => t.userEmail)).size;
    return { totalRevenue, totalTxns, monthRevenue, monthTxns, totalGST, monthGST, uniqueUsers };
  }, [transactions]);

  const saveEmployees = async (list) => {
    setEmployees(list);
    await _saveAdmin("employees", list);
  };
  const addEmployee = async () => {
    if (!newEmp.name.trim() || !newEmp.email.trim()) return;
    const e = {
      id: "emp_" + Date.now(),
      name: newEmp.name.trim(),
      email: newEmp.email.trim().toLowerCase(),
      role: newEmp.role,
      joinDate: Date.now()
    };
    await saveEmployees([...employees, e]);
    setNewEmp({ name: "", email: "", role: "support" });
  };
  const removeEmployee = async (id) => {
    await saveEmployees(employees.filter((e) => e.id !== id));
  };
  const updateRole = async (id, role) => {
    await saveEmployees(employees.map((e) => (e.id === id ? { ...e, role } : e)));
  };

  const saveFee = async () => {
    const n = Number(feeInput);
    if (!n || n < 1) return;
    const newFees = { ...fees, unlockFee: n };
    setFees(newFees);
    await _saveAdmin("fees", newFees);
    setEditingFee(false);
  };

  const saveSettings = async (next) => {
    setSettings(next);
    await _saveAdmin("settings", next);
  };

  const ROLES = [
    { value: "super_admin", label: "सुपर अॅडमिन", color: "#7f1d1d", desc: "सर्व अधिकार" },
    { value: "accountant", label: "लेखापाल (CA)", color: "#15803d", desc: "लेखांकन + GST view" },
    { value: "support", label: "ग्राहक सहाय्य", color: "#1e4d6b", desc: "तक्रारी हाताळणी" },
    { value: "operator", label: "ऑपरेटर", color: "#b45309", desc: "मूलभूत कार्ये" }
  ];
  const getRole = (v) => ROLES.find((r) => r.value === v) || ROLES[3];

  return (
    <div className="min-h-screen w-full" style={{ background: "linear-gradient(to bottom, #fdf6ec, #f7e6d3)", fontFamily: "'Tiro Devanagari Marathi', 'Noto Serif Devanagari', serif" }}>
      <FontImport />

      {/* Admin Header */}
      <div className="border-b-4 border-amber-700/30 shadow-md" style={{ background: "linear-gradient(135deg, #6b0f1a 0%, #8b1a1a 50%, #b45309 100%)" }}>
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center text-white text-xl border border-white/30">
            🛡
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[9px] uppercase tracking-[0.25em] text-amber-200 font-bold">अॅडमिन पॅनेल</div>
            <div className="text-white font-bold text-lg leading-tight truncate">विवाह जोडणी — व्यवस्थापन</div>
          </div>
          <button onClick={onSignOut} className="text-[10px] uppercase font-bold bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-full flex items-center gap-1 border border-white/30">
            <LogOut size={11} /> साइन आउट
          </button>
        </div>
        {/* Tabs */}
        <div className="max-w-5xl mx-auto px-2 pb-2">
          <div className="flex gap-1 overflow-x-auto">
            {[
              { k: "dashboard", l: "डॅशबोर्ड", icon: "📊" },
              { k: "employees", l: "कर्मचारी", icon: "👥" },
              { k: "accounting", l: "लेखांकन + GST", icon: "💰" },
              { k: "fees", l: "दर सेटिंग्ज", icon: "⚙️" }
            ].map((t) => (
              <button key={t.k}
                onClick={() => setTab(t.k)}
                className={"flex-shrink-0 px-3 py-2 rounded-t-lg text-xs font-bold transition flex items-center gap-1.5 " +
                           (tab === t.k ? "bg-amber-50 text-red-900 shadow-sm" : "text-amber-100 hover:bg-white/10")}>
                <span>{t.icon}</span> {t.l}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-5 pb-24">

        {/* === DASHBOARD === */}
        {tab === "dashboard" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCardA label="एकूण स्थळे" value={profiles.length} color="#b45309" />
              <StatCardA label="अनलॉक खरेदी" value={metrics.totalTxns} color="#15803d" />
              <StatCardA label="अद्वितीय ग्राहक" value={metrics.uniqueUsers} color="#1e4d6b" />
              <StatCardA label="एकूण उत्पन्न" value={formatINR(metrics.totalRevenue)} color="#7c3aed" small />
            </div>

            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-4">
              <div className="text-[10px] uppercase tracking-wider text-amber-800 font-bold mb-2">गेल्या ३० दिवसांत</div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl p-3 bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] uppercase text-emerald-800 font-bold">महिन्याचे उत्पन्न</div>
                  <div className="text-2xl font-bold text-emerald-900 tabular-nums">{formatINR(metrics.monthRevenue)}</div>
                  <div className="text-[10px] text-emerald-700 mt-0.5">{metrics.monthTxns} व्यवहार</div>
                </div>
                <div className="rounded-xl p-3 bg-amber-50 border border-amber-200">
                  <div className="text-[10px] uppercase text-amber-800 font-bold">GST जमा (महिना)</div>
                  <div className="text-2xl font-bold text-amber-900 tabular-nums">{formatINR(metrics.monthGST.cgst + metrics.monthGST.sgst + metrics.monthGST.igst)}</div>
                  <div className="text-[10px] text-amber-700 mt-0.5">१८% standard rate</div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-4">
              <div className="text-sm font-bold text-amber-950 mb-2">अलीकडील व्यवहार</div>
              {transactions.length === 0 ? (
                <div className="text-center py-6 text-xs text-amber-700/60 italic">अद्याप कोणताही व्यवहार नाही</div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {[...transactions].reverse().slice(0, 10).map((t) => (
                    <div key={t.id} className="flex items-center gap-2 px-2 py-1.5 bg-amber-50/50 rounded-lg text-[11px]">
                      <span className="text-emerald-700 flex-shrink-0">●</span>
                      <span className="flex-1 truncate"><span className="font-bold">{t.userEmail}</span> → {t.profileName ? maskSurname(t.profileName) : "—"}</span>
                      <span className="font-bold text-emerald-800 tabular-nums">{formatINR(t.amount)}</span>
                      <span className="text-amber-700/70 text-[10px]">{formatDateTime(t.timestamp)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* === EMPLOYEES === */}
        {tab === "employees" && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-4">
              <div className="text-sm font-bold text-amber-950 mb-3 flex items-center gap-2">
                <Plus size={14} /> नवीन कर्मचारी नोंदवा
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mb-2">
                <input value={newEmp.name} onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })}
                       placeholder="नाव" className="px-3 py-2 bg-white border-2 border-amber-700/20 rounded-lg text-sm focus:border-red-900 focus:outline-none" />
                <input value={newEmp.email} onChange={(e) => setNewEmp({ ...newEmp, email: e.target.value })}
                       placeholder="ईमेल" type="email" className="px-3 py-2 bg-white border-2 border-amber-700/20 rounded-lg text-sm focus:border-red-900 focus:outline-none" />
                <select value={newEmp.role} onChange={(e) => setNewEmp({ ...newEmp, role: e.target.value })}
                        className="px-3 py-2 bg-white border-2 border-amber-700/20 rounded-lg text-sm focus:border-red-900 focus:outline-none">
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <button onClick={addEmployee} disabled={!newEmp.name || !newEmp.email}
                        className="px-3 py-2 rounded-lg text-sm font-bold text-white disabled:opacity-50"
                        style={{ background: "linear-gradient(135deg, #6b0f1a, #b45309)" }}>
                  + नोंदवा
                </button>
              </div>
              <div className="text-[10px] text-amber-700/70 italic">४ भूमिका — सुपर अॅडमिन, लेखापाल, ग्राहक सहाय्य, ऑपरेटर</div>
            </div>

            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 overflow-hidden">
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-700/15 flex items-center gap-2">
                <Users size={14} className="text-amber-800" />
                <div className="text-sm font-bold text-amber-950">कर्मचारी यादी · {employees.length}</div>
              </div>
              {employees.length === 0 ? (
                <div className="text-center py-8 text-xs text-amber-700/60 italic">अद्याप कोणताही कर्मचारी नाही · वर नोंदवा</div>
              ) : (
                <div className="divide-y divide-amber-700/10">
                  {employees.map((e) => {
                    const r = getRole(e.role);
                    return (
                      <div key={e.id} className="p-3 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0" style={{ background: r.color }}>
                          {(e.name || "").charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-amber-950 truncate">{e.name}</div>
                          <div className="text-[11px] text-amber-700/80 truncate">{e.email}</div>
                          <div className="text-[10px] text-amber-700/60 mt-0.5">join: {formatDate(e.joinDate)}</div>
                        </div>
                        <select value={e.role} onChange={(ev) => updateRole(e.id, ev.target.value)}
                                className="text-[10px] px-2 py-1 rounded-md border border-amber-700/30 bg-white font-bold"
                                style={{ color: r.color }}>
                          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                        <button onClick={() => removeEmployee(e.id)} className="p-2 text-red-700 hover:bg-red-50 rounded-full" title="काढून टाका">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* === ACCOUNTING + GST === */}
        {tab === "accounting" && (
          <div className="space-y-4">
            {/* Company GST details */}
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-4">
              <div className="text-sm font-bold text-amber-950 mb-3">कंपनी तपशील</div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div><div className="text-[10px] uppercase text-amber-700">कंपनी नाव</div><div className="font-bold">{settings.companyName}</div></div>
                <div><div className="text-[10px] uppercase text-amber-700">GSTIN</div><div className="font-bold tabular-nums">{settings.gstin}</div></div>
                <div><div className="text-[10px] uppercase text-amber-700">HSN / SAC</div><div className="font-bold tabular-nums">{settings.hsn}</div></div>
                <div><div className="text-[10px] uppercase text-amber-700">राज्य</div><div className="font-bold">{settings.state}</div></div>
                <div><div className="text-[10px] uppercase text-amber-700">पत्ता</div><div className="font-bold">{settings.address}</div></div>
                <div><div className="text-[10px] uppercase text-amber-700">GST दर</div><div className="font-bold tabular-nums">१८% (CGST ९ + SGST ९)</div></div>
              </div>
            </div>

            {/* Revenue summary */}
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-emerald-300 overflow-hidden">
              <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200">
                <div className="text-sm font-bold text-emerald-900">एकूण उत्पन्न सारांश (Lifetime)</div>
              </div>
              <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <KV l="ढोबळ उत्पन्न" v={formatINR(metrics.totalRevenue)} c="#15803d" big />
                <KV l="Base (GST रहित)" v={formatINR(metrics.totalGST.base)} c="#1e4d6b" />
                <KV l="CGST (९%)" v={formatINR(metrics.totalGST.cgst)} c="#b45309" />
                <KV l="SGST (९%)" v={formatINR(metrics.totalGST.sgst)} c="#b45309" />
                <KV l="IGST (१८%)" v={formatINR(metrics.totalGST.igst)} c="#7c3aed" />
                <KV l="एकूण GST" v={formatINR(metrics.totalGST.cgst + metrics.totalGST.sgst + metrics.totalGST.igst)} c="#dc2626" />
                <KV l="निव्वळ उत्पन्न" v={formatINR(metrics.totalGST.base)} c="#15803d" big />
                <KV l="व्यवहार संख्या" v={metrics.totalTxns} c="#374151" />
              </div>
            </div>

            {/* GSTR-1 / 3B summary */}
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 overflow-hidden">
              <div className="px-4 py-2 bg-amber-100 border-b border-amber-300 flex items-center gap-2">
                <Award size={14} className="text-amber-800" />
                <div className="text-sm font-bold text-amber-950">GSTR-१ / GSTR-३B सारांश · गेल्या ३० दिवस</div>
              </div>
              <div className="p-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b-2 border-amber-700/30 text-left">
                        <th className="py-2 px-2 font-bold text-amber-900">HSN / SAC</th>
                        <th className="py-2 px-2 font-bold text-amber-900">सेवा वर्णन</th>
                        <th className="py-2 px-2 font-bold text-amber-900 text-right">करपात्र मूल्य</th>
                        <th className="py-2 px-2 font-bold text-amber-900 text-right">CGST</th>
                        <th className="py-2 px-2 font-bold text-amber-900 text-right">SGST</th>
                        <th className="py-2 px-2 font-bold text-amber-900 text-right">एकूण</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-amber-700/10">
                        <td className="py-2 px-2 tabular-nums">{settings.hsn}</td>
                        <td className="py-2 px-2">मॅट्रिमोनियल सेवा</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatINR(metrics.monthGST.base)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatINR(metrics.monthGST.cgst)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatINR(metrics.monthGST.sgst)}</td>
                        <td className="py-2 px-2 text-right tabular-nums font-bold">{formatINR(metrics.monthGST.total)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="text-[10px] text-amber-700/70 italic mt-2">CA-compliant GSTR रचना · monthly/quarterly filing साठी</div>
              </div>
            </div>

            {/* Transactions ledger */}
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 overflow-hidden">
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-700/15">
                <div className="text-sm font-bold text-amber-950">व्यवहार खातेबही (Ledger)</div>
              </div>
              {transactions.length === 0 ? (
                <div className="text-center py-8 text-xs text-amber-700/60 italic">अद्याप कोणताही व्यवहार नाही</div>
              ) : (
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full text-[11px]">
                    <thead className="sticky top-0 bg-amber-100 z-10">
                      <tr className="border-b border-amber-700/30">
                        <th className="py-2 px-2 text-left font-bold text-amber-900">दिनांक</th>
                        <th className="py-2 px-2 text-left font-bold text-amber-900">ग्राहक</th>
                        <th className="py-2 px-2 text-left font-bold text-amber-900">सेवा</th>
                        <th className="py-2 px-2 text-left font-bold text-amber-900">Razorpay ID</th>
                        <th className="py-2 px-2 text-right font-bold text-amber-900">Base</th>
                        <th className="py-2 px-2 text-right font-bold text-amber-900">GST</th>
                        <th className="py-2 px-2 text-right font-bold text-amber-900">एकूण</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...transactions].reverse().map((t) => {
                        const g = computeGST(t.amount);
                        return (
                          <tr key={t.id} className="border-b border-amber-700/10 hover:bg-amber-50/50">
                            <td className="py-1.5 px-2 text-amber-800">{formatDateTime(t.timestamp)}</td>
                            <td className="py-1.5 px-2 truncate max-w-[140px]">{t.userEmail}</td>
                            <td className="py-1.5 px-2 text-amber-700">{t.type === "unlock" ? "प्रोफाइल अनलॉक" : t.type}</td>
                            <td className="py-1.5 px-2 text-[10px] font-mono truncate max-w-[140px]" title={t.razorpay_payment_id || ""}>
                              {t.razorpay_payment_id
                                ? (t.simulated ? <span className="text-amber-700">sim · {t.razorpay_payment_id.slice(0, 14)}</span>
                                   : <span className="text-emerald-700">✓ {t.razorpay_payment_id}</span>)
                                : <span className="text-amber-700/50">—</span>}
                            </td>
                            <td className="py-1.5 px-2 text-right tabular-nums">{formatINR(g.base)}</td>
                            <td className="py-1.5 px-2 text-right tabular-nums text-amber-700">{formatINR(g.cgst + g.sgst + g.igst)}</td>
                            <td className="py-1.5 px-2 text-right tabular-nums font-bold text-emerald-800">{formatINR(t.amount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* === FEES === */}
        {tab === "fees" && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-5">
              <div className="text-sm font-bold text-amber-950 mb-3 flex items-center gap-2">
                <Award size={14} className="text-amber-700" /> प्रोफाइल अनलॉक शुल्क
              </div>
              <div className="flex items-center gap-3">
                <div className="text-3xl font-bold tabular-nums" style={{
                  background: "linear-gradient(135deg, #8b1a1a, #b45309)",
                  WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent"
                }}>
                  {editingFee ? (
                    <div className="flex items-center gap-1">
                      <span style={{ WebkitBackgroundClip: "unset", WebkitTextFillColor: "currentColor", color: "#8b1a1a" }}>₹</span>
                      <input type="number" value={feeInput} onChange={(e) => setFeeInput(e.target.value)}
                             className="w-24 px-2 py-1 border-2 border-red-900 rounded text-3xl font-bold tabular-nums focus:outline-none"
                             style={{ WebkitBackgroundClip: "unset", WebkitTextFillColor: "currentColor", color: "#8b1a1a", background: "transparent" }}
                             autoFocus />
                    </div>
                  ) : (
                    formatINR(fees.unlockFee)
                  )}
                </div>
                {editingFee ? (
                  <>
                    <button onClick={saveFee} className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800">
                      <Check size={12} className="inline mr-1" /> जतन करा
                    </button>
                    <button onClick={() => { setEditingFee(false); setFeeInput(String(fees.unlockFee)); }} className="px-3 py-1.5 rounded-lg text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200">
                      रद्द
                    </button>
                  </>
                ) : (
                  <button onClick={() => setEditingFee(true)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-700/30">
                    ✏ संपादन
                  </button>
                )}
              </div>
              <div className="text-[11px] text-amber-700/80 mt-3 italic">
                हे शुल्क PaymentModal मध्ये दिसते. एका प्रोफाइलसाठी एकवेळ. GST १८% समाविष्ट.
              </div>
              {/* GST breakdown preview */}
              <div className="mt-3 p-3 bg-amber-50/60 rounded-xl border border-amber-700/20">
                <div className="text-[10px] uppercase tracking-wider text-amber-800 font-bold mb-1">GST विभाजन</div>
                <div className="grid grid-cols-4 gap-2 text-[11px]">
                  {(() => {
                    const g = computeGST(fees.unlockFee || 99);
                    return [
                      ["Base", formatINR(g.base)],
                      ["CGST ९%", formatINR(g.cgst)],
                      ["SGST ९%", formatINR(g.sgst)],
                      ["एकूण", formatINR(g.total)]
                    ].map(([l, v]) => (
                      <div key={l} className="bg-white px-2 py-1 rounded">
                        <div className="text-[9px] text-amber-700">{l}</div>
                        <div className="font-bold tabular-nums">{v}</div>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </div>

            {/* Company settings */}
            <div className="rounded-2xl bg-white/85 backdrop-blur-sm border-2 border-amber-700/25 p-5">
              <div className="text-sm font-bold text-amber-950 mb-3 flex items-center gap-2">
                <BookOpen size={14} className="text-amber-700" /> कंपनी / GST सेटिंग्ज
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { k: "companyName", l: "कंपनी नाव" },
                  { k: "gstin", l: "GSTIN" },
                  { k: "hsn", l: "HSN / SAC कोड" },
                  { k: "state", l: "राज्य" },
                  { k: "address", l: "पत्ता" }
                ].map((f) => (
                  <div key={f.k}>
                    <label className="text-[10px] uppercase tracking-wider text-amber-800 font-bold">{f.l}</label>
                    <input value={settings[f.k]} onChange={(e) => saveSettings({ ...settings, [f.k]: e.target.value })}
                           className="w-full px-3 py-2 mt-1 bg-white border-2 border-amber-700/20 rounded-lg text-sm focus:border-red-900 focus:outline-none" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Admin sub-components
function StatCardA({ label, value, color, small }) {
  return (
    <div className="rounded-xl bg-white/85 backdrop-blur-sm border-2 p-3" style={{ borderColor: color + "30" }}>
      <div className="text-[10px] uppercase tracking-wider font-bold" style={{ color }}>{label}</div>
      <div className={"font-bold tabular-nums mt-1 " + (small ? "text-lg" : "text-2xl")} style={{ color }}>{value}</div>
    </div>
  );
}
function KV({ l, v, c, big }) {
  return (
    <div className="bg-white px-3 py-2 rounded-lg border border-amber-700/15">
      <div className="text-[9px] uppercase tracking-wider font-bold" style={{ color: c }}>{l}</div>
      <div className={"font-bold tabular-nums " + (big ? "text-base" : "text-sm")} style={{ color: c }}>{v}</div>
    </div>
  );
}

function PaymentModal({ profile, action, fee, currentUserEmail, currentUser, onConfirm, onCancel }) {
  const [processing, setProcessing] = useState(false);
  const [scriptStatus, setScriptStatus] = useState("loading"); // loading | ready | failed
  const [error, setError] = useState(null);

  // Load Razorpay checkout script on mount
  useEffect(() => {
    if (window.Razorpay) { setScriptStatus("ready"); return; }
    const existing = document.querySelector("script[src='" + RAZORPAY_SCRIPT + "']");
    if (existing) {
      existing.addEventListener("load", () => setScriptStatus("ready"));
      existing.addEventListener("error", () => setScriptStatus("failed"));
      return;
    }
    const s = document.createElement("script");
    s.src = RAZORPAY_SCRIPT;
    s.async = true;
    s.onload = () => setScriptStatus("ready");
    s.onerror = () => setScriptStatus("failed");
    document.body.appendChild(s);
  }, []);

  if (!profile) return null;
  const PRICE = Number(fee) || 99;
  const actionLabel = action === "tree" ? "रिलेशन ट्री पाहणे" : (action === "view" ? "संपूर्ण प्रोफाइल पाहणे" : "पसंती देणे");
  const displayName = maskSurname(profile.name);

  const handlePay = () => {
    setError(null);
    // Razorpay available → real checkout
    if (window.Razorpay && scriptStatus === "ready") {
      setProcessing(true);
      const options = {
        key: RAZORPAY_KEY,
        amount: PRICE * 100, // paise मध्ये
        currency: "INR",
        name: "विवाह जोडणी",
        description: actionLabel + " · " + displayName,
        handler: async (response) => {
          // Payment successful → response.razorpay_payment_id
          await onConfirm({
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_order_id: response.razorpay_order_id || null,
            razorpay_signature: response.razorpay_signature || null
          });
          setProcessing(false);
        },
        prefill: {
          name: (currentUser && currentUser.name) || "",
          email: currentUserEmail || "",
          contact: (currentUser && currentUser.contact && currentUser.contact.replace(/\D/g, "").slice(-10)) || ""
        },
        notes: {
          profile_id: profile.id,
          profile_name: profile.name,
          action: action,
          hsn: HSN_MATRIMONIAL,
          user_email: currentUserEmail || ""
        },
        theme: { color: "#8b1a1a" },
        modal: {
          ondismiss: () => {
            setProcessing(false);
            setError("पेमेंट रद्द केले");
          }
        }
      };
      try {
        const rzp = new window.Razorpay(options);
        rzp.on("payment.failed", (resp) => {
          setProcessing(false);
          setError("पेमेंट अयशस्वी: " + ((resp.error && resp.error.description) || "अज्ञात त्रुटी"));
        });
        rzp.open();
      } catch (e) {
        setProcessing(false);
        setError("Razorpay त्रुटी: " + e.message);
      }
      return;
    }
    // Fallback simulation (script failed)
    setProcessing(true);
    setTimeout(async () => {
      await onConfirm({ razorpay_payment_id: "sim_" + Date.now(), simulated: true });
      setProcessing(false);
    }, 800);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full overflow-hidden border-2 border-amber-700/40">
        {/* Header */}
        <div className="px-5 py-4 text-white relative"
             style={{ background: "linear-gradient(135deg, #6b0f1a 0%, #8b1a1a 50%, #b45309 100%)" }}>
          <div className="flex items-center gap-2 mb-1">
            <Lock size={16} className="text-amber-200" />
            <span className="text-[10px] uppercase tracking-[0.25em] font-bold opacity-90">प्रोफाइल अनलॉक</span>
          </div>
          <div className="text-lg font-bold">प्रिमियम संपर्क</div>
          <div className="text-xs opacity-90 mt-0.5 italic">{actionLabel} साठी आवश्यक</div>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-50/60 border border-amber-700/20">
            <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 border border-amber-700/30"
                 style={{ background: profile.gender === "मुलगा" ? "#1e4d6b" : "#8b1a1a" }}>
              {profile.photo
                ? <img src={profile.photo} alt="" className="w-full h-full object-cover" />
                : <span className="text-white flex items-center justify-center w-full h-full text-xl">{profile.gender === "मुलगा" ? "♂" : "♀"}</span>}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-amber-800 font-bold flex items-center gap-1">
                <Lock size={9} /> लॉक केलेले
              </div>
              <div className="font-bold text-amber-950 truncate">{displayName}</div>
              <div className="text-[11px] text-amber-700/80">{profile.jaat || "—"}</div>
            </div>
          </div>

          <div className="text-center py-2 border-t border-b border-amber-700/15">
            <div className="text-[10px] uppercase tracking-wider text-amber-700 font-bold mb-0.5">एकवेळ शुल्क (GST सह)</div>
            <div className="text-4xl font-bold tabular-nums" style={{
              background: "linear-gradient(135deg, #8b1a1a, #b45309)",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent"
            }}>₹{PRICE}</div>
            <div className="text-[10px] text-emerald-700 font-bold mt-1">✓ कायमचे अनलॉक — पुन्हा शुल्क नाही</div>
          </div>

          <div className="space-y-1.5 text-[11px] text-amber-900">
            <div className="flex items-center gap-2"><Check size={11} className="text-emerald-600 flex-shrink-0" /> संपूर्ण नाव (सरनेमसहित) दिसेल</div>
            <div className="flex items-center gap-2"><Check size={11} className="text-emerald-600 flex-shrink-0" /> ♥ पसंती देता येईल</div>
            <div className="flex items-center gap-2"><Check size={11} className="text-emerald-600 flex-shrink-0" /> रिलेशन ट्री व AI विश्लेषण</div>
            <div className="flex items-center gap-2"><Check size={11} className="text-emerald-600 flex-shrink-0" /> कायमस्वरूपी प्रवेश</div>
          </div>

          {error && (
            <div className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
              <X size={11} className="flex-shrink-0" /> {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button onClick={onCancel} disabled={processing}
                    className="flex-1 py-2.5 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-700/30 transition disabled:opacity-50">
              रद्द करा
            </button>
            <button onClick={handlePay} disabled={processing || scriptStatus === "loading"}
                    className="flex-[2] py-2.5 text-sm font-bold text-white rounded-lg shadow-md transition disabled:opacity-60 flex items-center justify-center gap-1.5"
                    style={{ background: "linear-gradient(135deg, #6b0f1a 0%, #8b1a1a 50%, #b45309 100%)" }}>
              {processing
                ? <><Loader2 size={14} className="animate-spin" /> Razorpay उघडत आहे...</>
                : scriptStatus === "loading"
                ? <><Loader2 size={14} className="animate-spin" /> लोड होत आहे...</>
                : <>💳 Razorpay द्वारे ₹{PRICE} भरा</>}
            </button>
          </div>

          {/* Razorpay status + test card hint */}
          <div className="text-center pt-1 space-y-0.5">
            <div className="text-[10px] font-bold flex items-center justify-center gap-1.5"
                 style={{ color: scriptStatus === "ready" ? "#15803d" : scriptStatus === "failed" ? "#b45309" : "#92400e" }}>
              {scriptStatus === "ready" ? "✓" : scriptStatus === "failed" ? "⚠" : "⏳"}
              {scriptStatus === "ready" ? "Razorpay Test Mode सक्षम · सुरक्षित" :
               scriptStatus === "failed" ? "Razorpay लोड अयशस्वी · simulation mode" :
               "Razorpay स्क्रिप्ट लोड होत आहे..."}
            </div>
            <div className="text-[9px] text-amber-700/60 italic">
              टेस्ट कार्ड: <span className="font-mono">4111 1111 1111 1111</span> · CVV कोणताही · OTP <span className="font-mono">123456</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState("home");
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeProfile, setActiveProfile] = useState(null);
  const [matchTarget, setMatchTarget] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [pairMode, setPairMode] = useState("network");
  const [treeFrom, setTreeFrom] = useState("matches");
  // === Auth + interests ===
  const [currentUserEmail, setCurrentUserEmail] = useState(null);
  const [interestGraph, setInterestGraph] = useState({});
  const [unlockGraph, setUnlockGraph] = useState({});
  const [paymentModal, setPaymentModal] = useState(null);
  const [fees, setFees] = useState({ unlockFee: 99 });
  const [activeSection, setActiveSection] = useState(null);
  const [viewingProfile, setViewingProfile] = useState(null);
  const currentUser = useMemo(
    () => profiles.find((p) => (p.email || "").toLowerCase() === (currentUserEmail || "").toLowerCase()) || null,
    [profiles, currentUserEmail]
  );

  useEffect(() => {
    // Timeout failsafe — 5 sec नंतर loading force-stop
    const timeout = setTimeout(() => setLoading(false), 5000);
    (async () => {
      try {
        const stored = await loadProfiles();
      // Auto-fix legacy photo URLs + missing contact in seed profiles
      const refreshed = stored.map((p) => {
        let next = p;
        if ((p.id || "").startsWith("seed_") && (!p.photo || p.photo.startsWith("http"))) {
          next = { ...next, photo: _avatar(p.name, p.gender) };
        }
        if (!next.contact && (next.id || "").startsWith("seed_")) {
          const idx = parseInt(next.id.replace("seed_", ""), 10) || 1;
          next = { ...next, contact: "+91 9" + String((876543210 + idx * 99173) % 1000000000).padStart(9, "0") };
        }
        return next;
      });
      const ids = new Set(refreshed.map((p) => p.id));
      const fresh = (SEED_PROFILES || []).filter((p) => !ids.has(p.id));
      const finalProfiles = [...refreshed, ...fresh];
      setProfiles(finalProfiles);
      // Load interest graph + session
      let g = await _loadInterestGraph();
      // First-run seeding: if graph is empty, populate demo interests
      if (Object.keys(g).length === 0) {
        g = _buildSeedInterests(finalProfiles);
        if (Object.keys(g).length > 0 && hasStorage()) {
          await _saveInterestGraph(g);
        }
      }
      setInterestGraph(g);
      const u = await _loadUnlockGraph();
      setUnlockGraph(u);
      const adminFees = await _loadAdmin("fees");
      if (adminFees) setFees(adminFees);
      const sess = await _loadSession();
      if (sess) setCurrentUserEmail(sess);
      } catch (e) {
        // Storage या कोणत्याही error ने app hang होऊ नये
      } finally {
        clearTimeout(timeout);
        setLoading(false);
      }
      if (fresh && fresh.length > 0 && hasStorage()) {
        fresh.forEach((p) => saveProfile(p).catch(() => {}));
      }
    })();
  }, []);

  const refresh = async () => {
    const list = await loadProfiles();
    setProfiles(list);
  };

  const handleLogin = async (email) => {
    setCurrentUserEmail(email);
    await _saveSession(email);
    setView("myprofile");
  };

  const handleSignOut = async () => {
    setCurrentUserEmail(null);
    await _saveSession(null);
    setView("home");
  };

  const handleLike = async (toId) => {
    if (!currentUserEmail) return;
    const g = await addInterest(currentUserEmail, toId);
    setInterestGraph(g);
  };

  const handleUnlike = async (toId) => {
    if (!currentUserEmail) return;
    const g = await removeInterest(currentUserEmail, toId);
    setInterestGraph(g);
  };

  // === Paywall: unlock + payment flow ===
  const isUnlocked = (toId) => {
    if (!currentUserEmail) return false;
    const list = unlockGraph[currentUserEmail] || [];
    return list.includes(toId);
  };

  const requestUnlock = (profile, postAction) => {
    setPaymentModal({ profile, postAction });
  };

  const confirmPayment = async (rzpResponse) => {
    if (!paymentModal || !currentUserEmail) return;
    const { profile, postAction } = paymentModal;
    const g = await addUnlock(currentUserEmail, profile.id);
    setUnlockGraph(g);
    // Log transaction to admin ledger (CA-style audit trail)
    await logTransaction({
      id: "txn_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
      userEmail: currentUserEmail,
      profileId: profile.id,
      profileName: profile.name,
      amount: fees.unlockFee || 99,
      type: "unlock",
      action: postAction,
      hsn: HSN_MATRIMONIAL,
      timestamp: Date.now(),
      razorpay_payment_id: (rzpResponse && rzpResponse.razorpay_payment_id) || null,
      razorpay_order_id: (rzpResponse && rzpResponse.razorpay_order_id) || null,
      simulated: !!(rzpResponse && rzpResponse.simulated)
    });
    setPaymentModal(null);
    // Execute post-payment action
    if (postAction === "like") {
      await handleLike(profile.id);
    } else if (postAction === "tree") {
      setActiveProfile(currentUser);
      setMatchTarget(profile);
      setTreeFrom("profileDetail");
      setView("tree");
    } else if (postAction === "view") {
      setViewingProfile(profile);
      setView("profileDetail");
    }
  };

  if (!loading && !currentUserEmail && view !== "register") {
    return (
      <div
        className="min-h-screen w-full"
        style={{
          background:
            "radial-gradient(at 20% 0%, #fde8d0 0%, transparent 50%), radial-gradient(at 90% 100%, #f4cdb8 0%, transparent 50%), linear-gradient(to bottom, #fdf6ec, #f7e6d3)",
          fontFamily: "'Tiro Devanagari Marathi', 'Noto Serif Devanagari', serif"
        }}
      >
        <FontImport />
        <DecorativeBorder />
        <LoginScreen profiles={profiles} onLogin={handleLogin} onWantRegister={() => setView("register")} />
      </div>
    );
  }

  // === Admin route — admin@vivahjodani.com साठी वेगळा UI ===
  if (!loading && isAdminEmail(currentUserEmail)) {
    return (
      <AdminPanel
        profiles={profiles}
        interestGraph={interestGraph}
        unlockGraph={unlockGraph}
        fees={fees}
        setFees={setFees}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div
      className="min-h-screen w-full"
      style={{
        background:
          "radial-gradient(at 20% 0%, #fde8d0 0%, transparent 50%), radial-gradient(at 90% 100%, #f4cdb8 0%, transparent 50%), linear-gradient(to bottom, #fdf6ec, #f7e6d3)",
        fontFamily: "'Tiro Devanagari Marathi', 'Noto Serif Devanagari', serif"
      }}
    >
      <FontImport />
      <DecorativeBorder />

      <div className="max-w-3xl mx-auto px-4 py-6 pb-24 relative">
        <Header view={view} setView={setView} currentUser={currentUser} onSignOut={handleSignOut} />

        {loading ? (
          <div className="text-center py-20 text-amber-900">
            <Loader2 className="animate-spin inline mr-2" size={16} /> लोड होत आहे...
          </div>
        ) : view === "home" ? (
          <Home profiles={profiles} setView={setView} setPairMode={setPairMode} currentUser={currentUser} interestGraph={interestGraph} />
        ) : view === "myprofile" && currentUser ? (
          <MyProfile
            currentUser={currentUser}
            profiles={profiles}
            interestGraph={interestGraph}
            onOpenSection={(section) => { setActiveSection(section); setView("section"); }}
            onBack={() => setView("home")}
          />
        ) : view === "section" && currentUser && activeSection ? (
          <SectionList
            section={activeSection}
            currentUser={currentUser}
            interestGraph={interestGraph}
            isUnlocked={isUnlocked}
            requestUnlock={requestUnlock}
            onLike={handleLike}
            onUnlike={handleUnlike}
            onPick={(p) => { setViewingProfile(p); setView("profileDetail"); }}
            onBack={() => setView("myprofile")}
            onHome={() => setView("home")}
          />
        ) : view === "profileDetail" && currentUser && viewingProfile ? (
          <ProfileDetail
            profile={viewingProfile}
            currentUser={currentUser}
            interestGraph={interestGraph}
            isUnlocked={isUnlocked(viewingProfile.id)}
            requestUnlock={requestUnlock}
            onLike={handleLike}
            onUnlike={handleUnlike}
            onShowTree={() => { setActiveProfile(currentUser); setMatchTarget(viewingProfile); setTreeFrom("profileDetail"); setView("tree"); }}
            onBack={() => setView("section")}
            onHome={() => setView("home")}
          />
        ) : view === "add" ? (
          <ProfileForm
            onSave={async (p) => {
              await saveProfile(p);
              await refresh();
              setView("list");
            }}
            onCancel={() => setView("home")}
          />
        ) : view === "register" ? (
          <ProfileForm
            onSave={async (p) => {
              await saveProfile(p);
              await refresh();
              // Auto-login as the newly registered profile
              if (p.email) {
                setCurrentUserEmail(p.email);
                await _saveSession(p.email);
                setView("myprofile");
              } else {
                setView(currentUserEmail ? "home" : "loginGate");
              }
            }}
            onCancel={() => {
              // Not logged in → back to login screen (any non-"register" view triggers gate)
              setView(currentUserEmail ? "home" : "loginGate");
            }}
          />
        ) : view === "list" ? (
          <ProfileList
            profiles={profiles}
            onPick={(p) => {
              setActiveProfile(p);
              setView("matches");
            }}
            onDelete={(id) =>
              setConfirmState({
                msg: "हे स्थळ काढून टाकायचे का?",
                onYes: async () => {
                  await deleteProfile(id);
                  await refresh();
                  setConfirmState(null);
                }
              })
            }
          />
        ) : view === "pairs" ? (
          <PairsView
            mode={pairMode}
            profiles={profiles}
            onBack={() => setView("home")}
            onPickPair={(b, g) => {
              setActiveProfile(b);
              setMatchTarget(g);
              setTreeFrom("pairs");
              setView("tree");
            }}
          />
        ) : view === "matches" && activeProfile ? (
          <MatchView
            profile={activeProfile}
            allProfiles={profiles}
            onBack={() => setView("list")}
            onShowTree={(other) => {
              setMatchTarget(other);
              setTreeFrom("matches");
              setView("tree");
            }}
          />
        ) : view === "tree" && activeProfile && matchTarget ? (
          <RelationTreeView
            a={activeProfile}
            b={matchTarget}
            onBack={() => setView(treeFrom)}
            onHome={() => setView("home")}
          />
        ) : null}

        {confirmState && (
          <ConfirmDialog
            msg={confirmState.msg}
            onYes={confirmState.onYes}
            onNo={() => setConfirmState(null)}
          />
        )}

        {paymentModal && (
          <PaymentModal
            profile={paymentModal.profile}
            action={paymentModal.postAction}
            fee={fees.unlockFee}
            currentUserEmail={currentUserEmail}
            currentUser={currentUser}
            onConfirm={confirmPayment}
            onCancel={() => setPaymentModal(null)}
          />
        )}
      </div>
    </div>
  );
}

function CoupleIllustration() {
  return (
    <div className="flex justify-center mb-3">
      <img
        src="data:image/jpeg;base64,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"
        alt="नवरा-नवरीचे हात"
        className="w-56 h-auto drop-shadow-lg rounded-lg"
        style={{ filter: "drop-shadow(0 4px 8px rgba(139,26,26,0.25))" }}
      />
    </div>
  );
}
function Heart3D({ count }) {
  return (
    <div className="relative flex flex-col items-center" style={{ width: 64 }}>
      <style>{`
        @keyframes h3dSpin {
          0% { transform: rotateY(0deg) rotateX(-8deg); }
          100% { transform: rotateY(360deg) rotateX(-8deg); }
        }
        @keyframes h3dGlow {
          0%, 100% {
            filter: drop-shadow(0 0 6px rgba(220,38,38,0.55)) drop-shadow(0 4px 8px rgba(220,38,38,0.35));
          }
          50% {
            filter: drop-shadow(0 0 14px rgba(220,38,38,0.95)) drop-shadow(0 6px 12px rgba(251,191,36,0.6));
          }
        }
        @keyframes h3dBadgePop {
          0%, 92%, 100% { transform: scale(1); }
          95% { transform: scale(1.18); }
        }
        .h3d-stage { perspective: 280px; }
        .h3d-rotor {
          transform-style: preserve-3d;
          animation: h3dSpin 3.2s linear infinite, h3dGlow 1.6s ease-in-out infinite;
          will-change: transform, filter;
        }
        .h3d-badge {
          animation: h3dBadgePop 2.2s ease-in-out infinite;
        }
      `}</style>
      <div className="h3d-stage relative" style={{ width: 52, height: 52 }}>
        <div className="h3d-rotor absolute inset-0">
          <svg viewBox="0 0 24 24" className="w-full h-full" style={{ backfaceVisibility: "visible" }}>
            <defs>
              <radialGradient id="h3dGrad" cx="0.32" cy="0.28" r="0.95">
                <stop offset="0%" stopColor="#fef3c7" />
                <stop offset="22%" stopColor="#fca5a5" />
                <stop offset="58%" stopColor="#dc2626" />
                <stop offset="100%" stopColor="#7f1d1d" />
              </radialGradient>
              <linearGradient id="h3dShine" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fff" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#fff" stopOpacity="0" />
                <stop offset="100%" stopColor="#000" stopOpacity="0.18" />
              </linearGradient>
            </defs>
            <path
              d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41 0.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
              fill="url(#h3dGrad)"
              stroke="#fbbf24"
              strokeWidth="0.4"
            />
            <path
              d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41 0.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
              fill="url(#h3dShine)"
            />
            <ellipse cx="8.8" cy="7.2" rx="1.6" ry="2.2" fill="#fef3c7" opacity="0.55" />
          </svg>
        </div>
        {/* Front-facing count badge — does not rotate */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="h3d-badge bg-white text-red-900 font-bold text-[11px] rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center shadow-lg border-2 border-amber-700/70 tabular-nums">
            {count}
          </span>
        </div>
      </div>
      <div className="text-[8px] uppercase tracking-wider mt-1 font-bold text-red-900 flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-red-700 animate-pulse"></span>
        नवीन पसंती
      </div>
    </div>
  );
}

function MyProfile({ currentUser, profiles, interestGraph, onOpenSection, onBack }) {
  const userId = currentUser.id;
  const userEmail = (currentUser.email || "").toLowerCase();

  const sections = useMemo(() => {
    const myLikedIds = new Set(interestGraph[userEmail] || []);
    const likedMeIds = new Set();
    Object.entries(interestGraph || {}).forEach(([fe, list]) => {
      if (fe.toLowerCase() === userEmail) return;
      if ((list || []).includes(userId)) {
        const sender = profiles.find((p) => (p.email || "").toLowerCase() === fe.toLowerCase());
        if (sender) likedMeIds.add(sender.id);
      }
    });
    const opposite = profiles.filter((p) => p.id !== userId && p.gender && p.gender !== currentUser.gender);
    const networkMatches = opposite
      .filter((p) => !(p.gotra && currentUser.gotra && p.gotra === currentUser.gotra))
      .map((p) => ({ p, commons: findCommonRelatives(currentUser, p) }))
      .filter((x) => x.commons.length > 0)
      .map((x) => x.p);
    const networkIds = new Set(networkMatches.map((p) => p.id));
    const myInterests = opposite.filter((p) => myLikedIds.has(p.id));
    const likedMe = opposite.filter((p) => likedMeIds.has(p.id));
    const mutuals = opposite.filter((p) => myLikedIds.has(p.id) && likedMeIds.has(p.id));
    // अचूक मेळ — परस्पर पसंती + दोघांच्या जात अपेक्षा + दोघांच्या अपेक्षा-fit
    const perfectMutuals = mutuals.filter((p) => {
      const myCasteOK = _matchesCastePref(currentUser, p);
      const theirCasteOK = _matchesCastePref(p, currentUser);
      const myFit = _expectationFit(currentUser, p);
      const theirFit = _expectationFit(p, currentUser);
      return myCasteOK && theirCasteOK && myFit > 0 && theirFit > 0;
    });
    const perfectMatchIds = new Set(perfectMutuals.map((p) => p.id));
    return [
      { key: "network", num: "१", title: "नातेगोत्यातील स्थळे", list: networkMatches, color: "#b45309", icon: <Network size={18} />, desc: "सामायिक नातेवाईक असलेली स्थळे — आधीच ओळख असलेले मार्ग" },
      { key: "myLikes", num: "२", title: "पसंती दिलेली / द्यायची स्थळे", list: opposite, color: "#8b1a1a", icon: <Heart size={18} className="fill-current" />, desc: "सर्व स्थळे एकत्र — आधीच ♥ दिलेली + अद्याप पसंती द्यायची" },
      { key: "likedMe", num: "३", title: "मला पसंती मिळालेली स्थळे", list: likedMe, color: "#1e4d6b", icon: <ThumbsUp size={18} />, desc: "त्यांनी तुम्हाला पसंत केले · नातेगोत्यातील वेगळ्या रंगात", highlightNetwork: true, networkIds },
      { key: "mutual", num: "४", title: "बरोबर पसंतीची स्थळे · अचूक मेळ", list: opposite, color: "#15803d", icon: <Check size={18} />, desc: "सर्व स्थळे एकत्र · ⭐ बॅज = अचूक मेळ (परस्पर पसंती + अपेक्षा + जात जुळणी)", highlightPerfect: true, perfectMatchIds },
      { key: "topInterested", num: "५", title: "विशेष रुचि असलेली स्थळे · संपर्क", list: mutuals, color: "#7c3aed", icon: <Star size={18} className="fill-current" />, desc: "मुलगा + मुलगी दोघांनीही पसंत केले — दोघांचे संपर्क उपलब्ध" }
    ];
  }, [currentUser, profiles, interestGraph, userId, userEmail]);

  return (
    <div className="space-y-4">
      {/* User own profile card */}
      <div className="rounded-2xl overflow-hidden border-2 border-amber-700/30 shadow-lg" style={{ background: "linear-gradient(135deg, #fef3e0 0%, #fdf6ec 100%)" }}>
        <div className="p-4 flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-amber-700/40 flex-shrink-0"
               style={{ background: currentUser.gender === "मुलगा" ? "#1e4d6b" : "#8b1a1a" }}>
            {currentUser.photo
              ? <img src={currentUser.photo} alt="" className="w-full h-full object-cover" />
              : <div className="w-full h-full flex items-center justify-center text-white text-3xl">{currentUser.gender === "मुलगा" ? "♂" : "♀"}</div>}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-amber-800 font-bold">माझे प्रोफाइल</div>
            <div className="font-bold text-amber-950 text-lg truncate">{currentUser.name}</div>
            <div className="text-xs text-amber-900/70 truncate">
              {[currentUser.age && (currentUser.age + " वर्षे"), currentUser.education, currentUser.jaat].filter(Boolean).join(" • ")}
            </div>
            <div className="text-[10px] text-amber-700/80 truncate flex items-center gap-1 mt-0.5">
              <Mail size={10} /> {currentUser.email}
            </div>
          </div>
        </div>
      </div>

      {/* 5 large clickable section cards */}
      {sections.map((s) => (
        <button
          key={s.key}
          onClick={() => onOpenSection(s)}
          className="w-full text-left rounded-2xl border-2 shadow-md hover:shadow-xl active:scale-[0.99] transition-all overflow-hidden relative group"
          style={{
            background: "linear-gradient(135deg, " + s.color + "12 0%, rgba(255,255,255,0.92) 70%)",
            borderColor: s.color + "40"
          }}
        >
          <div className="absolute -right-6 -top-6 w-32 h-32 rounded-full opacity-10 group-hover:opacity-20 blur-2xl transition-opacity" style={{ background: s.color }}></div>
          <div className="p-4 flex items-center gap-3 relative">
            <div className="flex flex-col items-center justify-center w-14 h-14 rounded-2xl text-white flex-shrink-0 shadow-md"
                 style={{ background: "linear-gradient(135deg, " + s.color + ", " + s.color + "dd)" }}>
              <div className="text-[18px] font-bold leading-none">{s.num}</div>
              <div className="mt-0.5">{s.icon}</div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-amber-950 text-base leading-tight">{s.title}</div>
              <div className="text-[11px] text-amber-900/70 mt-0.5">{s.desc}</div>
            </div>
            <div className="flex flex-col items-end flex-shrink-0">
              {s.key === "likedMe" && s.list.length > 0 ? (
                <Heart3D count={s.list.length} />
              ) : (
                <>
                  <div className="text-3xl font-bold tabular-nums leading-none"
                       style={{
                         background: "linear-gradient(135deg, " + s.color + ", " + s.color + "aa)",
                         WebkitBackgroundClip: "text",
                         WebkitTextFillColor: "transparent"
                       }}>
                    {s.list.length}
                  </div>
                  <div className="text-[9px] uppercase tracking-wider mt-0.5 font-bold flex items-center gap-0.5" style={{ color: s.color }}>
                    पहा <ChevronRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </>
              )}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

function SectionList({ section, currentUser, interestGraph, isUnlocked, requestUnlock, onLike, onUnlike, onPick, onBack, onHome }) {
  const userEmail = (currentUser.email || "").toLowerCase();
  const myLikedIds = new Set(interestGraph[userEmail] || []);
  const networkIds = section.networkIds || new Set();
  const [filterMode, setFilterMode] = useState("all"); // "all" | "unlocked" | "locked"

  // Filter list आणि counts compute (memoized for performance)
  const { unlockedList, lockedList, likedList } = useMemo(() => {
    const u = [], l = [], liked = [];
    (section.list || []).forEach((p) => {
      if (isUnlocked && isUnlocked(p.id)) u.push(p); else l.push(p);
      if (myLikedIds.has(p.id)) liked.push(p);
    });
    return { unlockedList: u, lockedList: l, likedList: liked };
  }, [section.list, isUnlocked, interestGraph, userEmail]);

  const displayList = filterMode === "unlocked" ? unlockedList
                    : filterMode === "locked" ? lockedList
                    : filterMode === "liked" ? likedList
                    : section.list;

  const emptyMsg = filterMode === "unlocked"
    ? "अद्याप एकही स्थळ अनलॉक केलेले नाही · खाली लॉक केलेल्या स्थळांवर tap करा"
    : filterMode === "locked"
    ? "✓ या विभागातील सर्व स्थळे अनलॉक झाली आहेत"
    : filterMode === "liked"
    ? "अद्याप कोणत्याही स्थळाला ♥ पसंती दिलेली नाही · प्रोफाइलवर ♥ tap करा"
    : "या विभागात अद्याप कोणतेही स्थळ नाही";

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <button onClick={onBack} className="text-sm text-amber-800 flex items-center gap-1 hover:text-red-900">
          <ArrowLeft size={14} /> मागे
        </button>
      </div>

      {/* Section header */}
      <div className="rounded-2xl overflow-hidden border-2 shadow-md" style={{ borderColor: section.color + "40", background: "linear-gradient(135deg, " + section.color + "15, rgba(255,255,255,0.95))" }}>
        <div className="p-4 flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl flex flex-col items-center justify-center text-white shadow-md flex-shrink-0"
               style={{ background: "linear-gradient(135deg, " + section.color + ", " + section.color + "dd)" }}>
            <div className="text-lg font-bold leading-none">{section.num}</div>
            <div className="mt-0.5">{section.icon}</div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-amber-950 text-lg leading-tight">{section.title}</div>
            <div className="text-[11px] text-amber-900/70 mt-0.5">{section.desc}</div>
          </div>
          <div className="text-3xl font-bold tabular-nums" style={{ color: section.color }}>{section.list.length}</div>
        </div>
      </div>

      {/* Filter tabs — सर्व / अनलॉक / लॉक / पसंती */}
      <div className="bg-white/70 backdrop-blur-sm p-1 rounded-xl border-2 border-amber-700/20 shadow-sm">
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => setFilterMode("all")}
            className={"py-2 px-1 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 " +
                       (filterMode === "all" ? "bg-amber-100 text-amber-950 shadow-sm" : "text-amber-700 hover:bg-amber-50")}
          >
            सर्व · <span className="tabular-nums">{section.list.length}</span>
          </button>
          <button
            onClick={() => setFilterMode("unlocked")}
            className={"py-2 px-1 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 " +
                       (filterMode === "unlocked" ? "bg-emerald-100 text-emerald-900 shadow-sm border border-emerald-300" : "text-emerald-700 hover:bg-emerald-50")}
          >
            <Check size={10} /> अनलॉक·<span className="tabular-nums">{unlockedList.length}</span>
          </button>
          <button
            onClick={() => setFilterMode("locked")}
            className={"py-2 px-1 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 " +
                       (filterMode === "locked" ? "bg-red-100 text-red-900 shadow-sm border border-red-300" : "text-red-800/70 hover:bg-red-50")}
          >
            <Lock size={10} /> लॉक·<span className="tabular-nums">{lockedList.length}</span>
          </button>
          <button
            onClick={() => setFilterMode("liked")}
            className={"py-2 px-1 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 " +
                       (filterMode === "liked" ? "bg-pink-100 text-red-900 shadow-sm border border-red-300" : "text-red-800/70 hover:bg-pink-50")}
          >
            <Heart size={10} className="fill-current" /> पसंती·<span className="tabular-nums">{likedList.length}</span>
          </button>
        </div>
      </div>

      {/* Profile cards */}
      {displayList.length === 0 ? (
        <div className="text-center py-12 text-sm text-amber-900/60 italic bg-white/50 rounded-2xl border border-amber-700/20 px-4">
          {emptyMsg}
        </div>
      ) : (
        <div className="space-y-2">
          {displayList.map((p) => {
            const isNet = section.highlightNetwork && networkIds.has(p.id);
            const isLiked = myLikedIds.has(p.id);
            const unlocked = isUnlocked && isUnlocked(p.id);
            // गेट: Network + LikedMe दोन्ही discovery sections — masked + tap-to-pay
            const isDiscoverySection = section.key === "network" || section.key === "likedMe";
            const showMaskedName = isDiscoverySection && !unlocked;
            const displayName = showMaskedName ? maskSurname(p.name) : p.name;
            // अचूक मेळ — परस्पर पसंती + अपेक्षा + जात जुळणारे (फक्त विभाग ४ साठी)
            const perfectIds = section.perfectMatchIds || new Set();
            const isPerfect = section.highlightPerfect && perfectIds.has(p.id);
            const handleTap = () => {
              if (isDiscoverySection && !unlocked && requestUnlock) {
                requestUnlock(p, "view");
              } else {
                onPick(p);
              }
            };
            return (
              <div key={p.id}
                   className="rounded-xl border-2 bg-white/85 backdrop-blur-sm shadow-sm hover:shadow-md transition-all overflow-hidden"
                   style={
                     isPerfect ? { borderColor: "#15803d", background: "linear-gradient(90deg, #d1fae5 0%, rgba(255,255,255,0.92) 60%)" } :
                     isNet ? { borderColor: "#b45309", background: "linear-gradient(90deg, #fef3c7 0%, rgba(255,255,255,0.9) 60%)" } :
                     { borderColor: section.color + "25" }
                   }>
                <div className="p-3 flex items-center gap-3">
                  <button onClick={handleTap} className="w-14 h-14 rounded-full overflow-hidden flex-shrink-0 border-2 relative"
                          style={{ background: p.gender === "मुलगा" ? "#1e4d6b" : "#8b1a1a", borderColor: isPerfect ? "#15803d" : (isNet ? "#b45309" : "transparent") }}>
                    {p.photo
                      ? <img src={p.photo} alt="" className="w-full h-full object-cover" />
                      : <span className="text-white text-xl flex items-center justify-center w-full h-full">{p.gender === "मुलगा" ? "♂" : "♀"}</span>}
                    {showMaskedName && section.key === "network" && (
                      <div className="absolute inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center">
                        <Lock size={18} className="text-white drop-shadow-lg" />
                      </div>
                    )}
                  </button>
                  <button onClick={handleTap} className="flex-1 min-w-0 text-left">
                    <div className="font-bold text-amber-950 truncate flex items-center gap-1.5 flex-wrap">
                      <span className={showMaskedName ? "tracking-wider" : ""}>{displayName}</span>
                      {showMaskedName && <Lock size={11} className="text-amber-700 flex-shrink-0" />}
                      {isNet && <span className="text-[8px] uppercase tracking-wider bg-amber-700 text-white px-1.5 py-0.5 rounded">नातेगोत्यातील</span>}
                      {isPerfect && <span className="text-[8px] uppercase tracking-wider bg-emerald-700 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5">⭐ अचूक मेळ</span>}
                    </div>
                    <div className="text-[11px] text-amber-900/70 truncate">
                      {[p.age && (p.age + " वर्षे"), p.jaat, p.education].filter(Boolean).join(" · ")}
                    </div>
                    <div className="text-[10px] text-amber-700/80 truncate flex items-center gap-1 mt-0.5">
                      {showMaskedName
                        ? <><Lock size={9} /> <span className="italic">पैसे भरून प्रोफाइल पहा</span></>
                        : <><MapPin size={9} /> {p.mulGaav || "—"}</>}
                    </div>
                  </button>
                  <div className="flex flex-col items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => {
                        if (isLiked) return onUnlike(p.id);
                        if (!unlocked && requestUnlock) return requestUnlock(p, "like");
                        onLike(p.id);
                      }}
                      className={"w-9 h-9 rounded-full flex items-center justify-center transition relative " +
                                 (isLiked ? "bg-red-900 text-white" : "bg-amber-100 text-red-900 hover:bg-amber-200")}
                      title={isLiked ? "पसंती काढा" : (unlocked ? "पसंती द्या" : "अनलॉक + पसंती")}
                    >
                      <Heart size={14} className={isLiked ? "fill-current" : ""} />
                      {!isLiked && !unlocked && (
                        <Lock size={8} className="absolute -bottom-0.5 -right-0.5 bg-white text-amber-800 rounded-full p-0.5 border border-amber-700/40" />
                      )}
                    </button>
                    <ChevronRight size={14} className="text-amber-700" />
                  </div>
                </div>
                {/* Section 5 — दोघांचे संपर्क (mutual matches साठी) */}
                {section.key === "topInterested" && (
                  <div className="border-t-2 border-purple-300/40 mt-1"
                       style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.05) 0%, rgba(22,163,74,0.04) 100%)" }}>
                    {/* तुमचा संपर्क */}
                    <div className="px-3 pt-2 pb-1.5 flex items-center gap-2 flex-wrap border-b border-purple-200/40">
                      <div className="text-[9px] uppercase tracking-wider font-bold text-purple-800 flex items-center gap-1">
                        <UserCircle size={10} /> तुमचा:
                      </div>
                      {currentUser.contact ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-900 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200 tabular-nums">
                          <Phone size={9} /> {currentUser.contact}
                        </span>
                      ) : (
                        <span className="text-[10px] italic text-amber-700/60">क्रमांक नाही</span>
                      )}
                    </div>
                    {/* त्यांचा संपर्क */}
                    <div className="px-3 py-2 flex items-center gap-2 flex-wrap">
                      <div className="text-[9px] uppercase tracking-wider font-bold text-emerald-800 flex items-center gap-1">
                        <Phone size={10} /> {(p.name || "").split(" ")[0]}चा:
                      </div>
                      {p.contact ? (
                        <>
                          <a
                            href={"tel:" + p.contact.replace(/\s/g, "")}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-1 rounded-full border border-emerald-300 transition tabular-nums"
                            title="कॉल करा"
                          >
                            <Phone size={10} /> {p.contact}
                          </a>
                          <a
                            href={"https://wa.me/" + p.contact.replace(/[^\d]/g, "")}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-green-700 bg-green-50 hover:bg-green-100 px-2 py-1 rounded-full border border-green-300 transition"
                            title="WhatsApp"
                          >
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.97L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.83 14.04c-.24.69-1.21 1.28-1.93 1.45-.51.11-1.18.2-3.44-.74-2.89-1.2-4.75-4.13-4.89-4.32-.14-.19-1.16-1.54-1.16-2.94 0-1.4.74-2.09 1-2.38.21-.24.55-.34.88-.34.1 0 .2.01.29.01.27.01.4.03.58.45.21.51.74 1.78.81 1.91.07.13.12.29.02.45-.09.16-.18.27-.34.45-.16.18-.32.32-.48.5-.16.16-.34.34-.14.69.2.34.88 1.45 1.88 2.34 1.29 1.15 2.36 1.51 2.71 1.66.35.14.55.12.75-.07.2-.19.86-1 1.09-1.36.23-.36.46-.3.78-.18.32.13 2.03.96 2.38 1.13.35.17.58.26.66.4.08.15.08.83-.16 1.53z"/></svg>
                            WhatsApp
                          </a>
                        </>
                      ) : (
                        <span className="text-[10px] italic text-amber-700/60">क्रमांक उपलब्ध नाही</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProfileDetail({ profile: p, currentUser, interestGraph, isUnlocked, requestUnlock, onLike, onUnlike, onShowTree, onBack, onHome }) {
  const userEmail = (currentUser.email || "").toLowerCase();
  const isLiked = (interestGraph[userEmail] || []).includes(p.id);
  const commons = useMemo(() => findCommonRelatives(currentUser, p), [currentUser, p]);
  const isBoy = p.gender === "मुलगा";
  const theme = isBoy ? "#1e4d6b" : "#8b1a1a";
  const themeLight = isBoy ? "#2c6e8f" : "#b8311e";

  const fmtRel = (r) => r && r.name ? (r.name + (r.gaon ? " (" + r.gaon + (r.pincode ? ", पिन " + r.pincode : "") + ")" : "")) : null;
  const relList = (arr) => Array.isArray(arr) ? arr.map(fmtRel).filter(Boolean) : [];

  return (
    <div className="space-y-3">
      {/* Top navigation */}
      <div className="flex items-center">
        <button onClick={onBack} className="text-sm text-amber-800 flex items-center gap-1 hover:text-red-900">
          <ArrowLeft size={14} /> मागे
        </button>
      </div>

      {/* Hero photo */}
      <div className="rounded-2xl overflow-hidden shadow-xl border-2 border-amber-700/30 relative">
        <div className="aspect-square w-full overflow-hidden" style={{ background: theme }}>
          {p.photo
            ? <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
            : <div className="w-full h-full flex items-center justify-center text-white text-[120px]">{isBoy ? "♂" : "♀"}</div>}
        </div>
        <div className="absolute bottom-0 left-0 right-0 p-4 pt-16 text-white"
             style={{ background: "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.78) 100%)" }}>
          <div className="text-2xl font-bold drop-shadow-lg">{p.name}</div>
          <div className="text-xs opacity-95 mt-1 drop-shadow flex flex-wrap gap-x-2 gap-y-0.5">
            {p.age && <span>🎂 {p.age} वर्षे</span>}
            {p.height && <span>📏 {p.height}</span>}
            {p.jaat && <span>🏛️ {p.jaat}</span>}
            {p.gotra && <span>📿 {p.gotra}</span>}
          </div>
        </div>
      </div>

      {/* Common relatives banner if any */}
      {commons.length > 0 && (
        <div className="rounded-xl border-2 border-amber-700/50 p-3"
             style={{ background: "linear-gradient(135deg, #fef3c7, #fde68a)" }}>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-full bg-amber-700 text-white flex items-center justify-center text-xs"><Network size={12} /></div>
            <div className="text-xs font-bold text-amber-900 uppercase tracking-wider">नातेगोत्यातील रिलेशन — {commons.length} सामायिक नातेवाईक</div>
          </div>
          <div className="space-y-1.5">
            {commons.slice(0, 4).map((c, i) => (
              <div key={i} className="text-[11.5px] text-amber-950 bg-white/70 rounded-lg px-2 py-1.5 border border-amber-700/20">
                <div className="font-bold flex items-center gap-1 flex-wrap">
                  <Heart size={10} className="text-red-700 fill-red-700" />
                  {c.name}
                  <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded font-bold ml-1"
                        style={{
                          background: c.pincodeMatch ? "#15803d" : c.gaonMatch ? "#b45309" : "#92400e",
                          color: "white"
                        }}>
                    {c.confidence}
                  </span>
                </div>
                <div className="text-[10px] mt-0.5 text-amber-900/80">
                  आपल्या कुटुंबात: <strong>{c.roleA}</strong> · त्यांच्या कुटुंबात: <strong>{c.roleB}</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => {
            if (isLiked) return onUnlike(p.id);
            if (!isUnlocked && requestUnlock) return requestUnlock(p, "like");
            onLike(p.id);
          }}
          className={"py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition relative " +
                     (isLiked ? "bg-red-900 text-amber-50 hover:bg-red-800" : "bg-amber-100 text-red-900 border-2 border-red-900/30 hover:bg-amber-200")}
        >
          <Heart size={16} className={isLiked ? "fill-current" : ""} />
          {isLiked
            ? "पसंती दिली आहे"
            : (isUnlocked
                ? "पसंती द्या"
                : <span className="flex items-center gap-1.5">पसंती द्या <Lock size={11} /></span>)}
        </button>
        <button
          onClick={() => {
            if (!isUnlocked && requestUnlock) return requestUnlock(p, "tree");
            onShowTree();
          }}
          className="py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 text-white relative"
          style={{ background: "linear-gradient(135deg, " + theme + ", " + themeLight + ")" }}>
          <GitBranch size={16} /> रिलेशन ट्री पहा
          {!isUnlocked && (
            <Lock size={11} className="ml-0.5 opacity-90" />
          )}
        </button>
      </div>
      {!isUnlocked && (
        <div className="text-[10px] text-center text-amber-800 -mt-1 italic flex items-center justify-center gap-1">
          <Lock size={10} /> या प्रोफाइलसाठी एकवेळ ₹९९ अनलॉक शुल्क लागेल
        </div>
      )}

      {/* 📞 संपर्क — call + WhatsApp */}
      {p.contact && (
        <DetailSection title="📞 संपर्क" color={theme}>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={"tel:" + p.contact.replace(/\s/g, "")}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 active:scale-95 px-3 py-2 rounded-lg border-2 border-emerald-300 transition tabular-nums shadow-sm"
              title="कॉल करा"
            >
              <Phone size={14} /> {p.contact}
            </a>
            <a
              href={"https://wa.me/" + p.contact.replace(/[^\d]/g, "")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-white bg-green-600 hover:bg-green-700 active:scale-95 px-3 py-2 rounded-lg transition shadow-sm"
              title="WhatsApp वर संदेश पाठवा"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.97L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.83 14.04c-.24.69-1.21 1.28-1.93 1.45-.51.11-1.18.2-3.44-.74-2.89-1.2-4.75-4.13-4.89-4.32-.14-.19-1.16-1.54-1.16-2.94 0-1.4.74-2.09 1-2.38.21-.24.55-.34.88-.34.1 0 .2.01.29.01.27.01.4.03.58.45.21.51.74 1.78.81 1.91.07.13.12.29.02.45-.09.16-.18.27-.34.45-.16.18-.32.32-.48.5-.16.16-.34.34-.14.69.2.34.88 1.45 1.88 2.34 1.29 1.15 2.36 1.51 2.71 1.66.35.14.55.12.75-.07.2-.19.86-1 1.09-1.36.23-.36.46-.3.78-.18.32.13 2.03.96 2.38 1.13.35.17.58.26.66.4.08.15.08.83-.16 1.53z"/></svg>
              WhatsApp
            </a>
          </div>
          <div className="text-[10px] text-amber-700/70 italic mt-1.5">
            कॉल करताना नम्र संभाषण ठेवा — कुटुंबाशी ओळख प्रथम करवून घ्या.
          </div>
        </DetailSection>
      )}

      {/* 📚 शिक्षण तपशील */}
      <DetailSection title="📚 शिक्षण तपशील" color={theme}>
        <DetailRow label="उच्च शिक्षण" value={p.educationLevel || p.education} />
        <DetailRow label="पदवी/प्रमाणपत्र" value={p.educationDegree} />
        <DetailRow label="महाविद्यालय" value={p.educationCollege} />
        <DetailRow label="उत्तीर्ण वर्ष" value={p.educationYear} />
      </DetailSection>

      {/* 💼 व्यवसाय तपशील */}
      <DetailSection title="💼 व्यवसाय / नोकरी तपशील" color={theme}>
        <DetailRow label="रोजगाराचा प्रकार" value={p.employmentType || p.occupation} />
        <DetailRow label="पद / हुद्दा" value={p.jobTitle} />
        <DetailRow label="कंपनी / संस्था" value={p.companyName} />
        <DetailRow label="कामाचे ठिकाण" value={p.workLocation} />
        <DetailRow label="अनुभव" value={p.workExperience ? (p.workExperience + " वर्षे") : null} />
        <DetailRow label="वार्षिक उत्पन्न" value={p.annualIncome} />
      </DetailSection>

      {/* 🌳 नात्यागोत्यातील ओळख */}
      <DetailSection title="🌳 नात्यागोत्यातील ओळख" color={theme}>
        <DetailRow label="जात" value={p.jaat} />
        <DetailRow label="उपजात" value={p.upjaat} />
        <DetailRow label="गोत्र" value={p.gotra} />
        <DetailRow label="कुलदैवत" value={p.kuldaivat} />
        <DetailRow label="मूळ गाव" value={p.mulGaav + (p.mulGaavPin ? " (पिन " + p.mulGaavPin + ")" : "")} />
      </DetailSection>

      {/* 👨‍👩‍👦 वडिलांकडे */}
      <DetailSection title="👨 वडिलांकडे कुटुंब" color={theme}>
        <DetailRow label="आजोबा" value={p.ajobaName + (p.ajobaGaav ? " (" + p.ajobaGaav + ")" : "")} />
        <DetailRow label="वडील" value={p.fatherName} />
        <DetailRow label="आत्या" value={relList(p.fatherSisters).join(", ")} />
        <DetailRow label="काका" value={relList(p.fatherBrothers).join(", ")} />
        <DetailRow label="काकू" value={relList(p.fatherBrothersWives).join(", ")} />
      </DetailSection>

      {/* 👩 आईकडे */}
      <DetailSection title="👩 आईकडे कुटुंब" color={theme}>
        <DetailRow label="आईचे मूळ गाव" value={(p.motherMulGaav || "") + (p.motherMulGaavPin ? " (पिन " + p.motherMulGaavPin + ")" : "")} />
        <DetailRow label="आजोबा-आईकडे" value={p.motherFatherName} />
        <DetailRow label="आई" value={p.motherName} />
        <DetailRow label="मावशी" value={relList(p.motherSisters).join(", ")} />
        <DetailRow label="मामा" value={relList(p.motherBrothers).join(", ")} />
      </DetailSection>

      {/* 💍 अपेक्षा */}
      {(p.expMaritalStatus || p.expMinAge || p.expMinEducation || p.expOccupation || p.expCastePref) && (
        <DetailSection title={"💍 " + (isBoy ? "मुलाची मुलीकडून अपेक्षा" : "मुलीची मुलाकडून अपेक्षा")} color={theme}>
          <DetailRow label="वैवाहिक स्थिती" value={p.expMaritalStatus} />
          <DetailRow label="वयोमर्यादा" value={(p.expMinAge || p.expMaxAge) ? ((p.expMinAge || "—") + " ते " + (p.expMaxAge || "—") + " वर्षे") : null} />
          <DetailRow label="उंची" value={(p.expMinHeight || p.expMaxHeight) ? ((p.expMinHeight || "—") + " ते " + (p.expMaxHeight || "—")) : null} />
          <DetailRow label="रंगरूप" value={p.expComplexion} />
          <DetailRow label="शिक्षण" value={p.expMinEducation} />
          <DetailRow label="व्यवसाय" value={p.expOccupation} />
          <DetailRow label="जात अपेक्षा" value={p.expCastePref} />
          <DetailRow label="आर्थिक" value={p.expFinancial} />
          {p.expNotes && (
            <div className="bg-amber-100/60 border border-amber-700/30 rounded-lg p-2.5 mt-2">
              <div className="text-[9px] uppercase tracking-wider text-red-900 font-bold mb-1">विशेष अपेक्षा</div>
              <div className="text-[12px] text-amber-950 leading-relaxed">{p.expNotes}</div>
            </div>
          )}
        </DetailSection>
      )}
    </div>
  );
}

function DetailSection({ title, color, children }) {
  return (
    <div className="rounded-xl bg-white/85 backdrop-blur-sm border-2 shadow-sm overflow-hidden"
         style={{ borderColor: color + "30" }}>
      <div className="px-4 py-2.5 border-b font-bold text-sm" style={{ background: color + "10", color, borderColor: color + "20" }}>
        {title}
      </div>
      <div className="p-3 space-y-1.5">
        {children}
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  if (!value || (typeof value === "string" && !value.trim())) return null;
  return (
    <div className="flex gap-2 items-start text-xs py-1 border-b border-amber-700/10 last:border-0">
      <div className="w-1/3 text-amber-800/70 font-semibold flex-shrink-0">{label}</div>
      <div className="flex-1 text-amber-950 font-medium leading-relaxed">{value}</div>
    </div>
  );
}

function LoginScreen({ profiles, onLogin, onWantRegister }) {
  const [email, setEmail] = useState("");
  const [showList, setShowList] = useState(false);
  const profilesWithEmail = (profiles || []).filter((p) => p.email);
  const filtered = email
    ? profilesWithEmail.filter((p) =>
        (p.email || "").toLowerCase().includes(email.toLowerCase()) ||
        (p.name || "").toLowerCase().includes(email.toLowerCase())
      )
    : profilesWithEmail;

  const tryLogin = (e) => {
    const target = e || email.trim().toLowerCase();
    if (!target) return;
    const match = profilesWithEmail.find((p) => (p.email || "").toLowerCase() === target);
    if (match) onLogin(match.email);
    else if (target.includes("@")) onLogin(target); // new email — treat as guest
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative" style={{ background: "radial-gradient(ellipse at top, #fef3c7 0%, #fdf6ec 50%, #fef3c7 100%)" }}>
      <div className="absolute top-10 left-1/2 -translate-x-1/2 w-64 h-32 rounded-full opacity-40 blur-3xl pointer-events-none"
           style={{ background: "radial-gradient(circle, #c9a22755 0%, transparent 70%)" }}></div>

      <div className="relative w-full max-w-sm bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl border-2 border-amber-700/30 p-6">
        <div className="text-center mb-5">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Sparkles size={12} className="text-amber-700 animate-pulse" />
            <span className="uppercase tracking-[0.3em] text-[10px] text-amber-800 font-bold">शुभमंगल सावधान</span>
            <Sparkles size={12} className="text-amber-700 animate-pulse" />
          </div>
          <h1 className="text-3xl font-bold"
              style={{
                background: "linear-gradient(135deg, #6b0f1a 0%, #c44d2e 50%, #8b1a1a 100%)",
                WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
                filter: "drop-shadow(0 2px 4px rgba(139,26,26,0.2))"
              }}>विवाह जोडणी</h1>
          <p className="text-xs text-amber-900/70 mt-1 italic">साइन इन करा</p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[10px] uppercase tracking-wider text-amber-900 font-bold">Gmail / ईमेल</label>
            <div className="relative mt-1">
              <input
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setShowList(true); }}
                onFocus={() => setShowList(true)}
                placeholder="उदा. user01@gmail.com"
                className="w-full px-3 py-2.5 bg-white border-2 border-amber-700/30 rounded-lg text-sm focus:border-red-900 focus:outline-none"
                onKeyDown={(e) => { if (e.key === "Enter") tryLogin(); }}
              />
              <Mail size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-700" />
            </div>
          </div>

          {showList && filtered.length > 0 && (
            <div className="max-h-48 overflow-y-auto bg-amber-50/70 rounded-lg border border-amber-700/20 divide-y divide-amber-700/10">
              {filtered.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setEmail(p.email); tryLogin(p.email.toLowerCase()); }}
                  className="w-full text-left px-3 py-2 hover:bg-amber-100 flex items-center gap-2 transition"
                >
                  {p.photo && <img src={p.photo} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-amber-950 truncate">{p.name}</div>
                    <div className="text-[10px] text-amber-700 truncate">{p.email}</div>
                  </div>
                  <ChevronRight size={14} className="text-amber-700" />
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => tryLogin()}
            disabled={!email.trim()}
            className="w-full py-3 rounded-lg font-bold text-white text-sm disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, #6b0f1a 0%, #8b1a1a 50%, #b45309 100%)" }}
          >
            साइन इन
          </button>

          {/* OR divider */}
          <div className="relative my-1">
            <div className="absolute inset-x-0 top-1/2 h-px bg-amber-700/25"></div>
            <div className="relative text-center">
              <span className="bg-white/85 px-3 text-[10px] uppercase tracking-[0.3em] text-amber-800 font-bold">किंवा</span>
            </div>
          </div>

          {/* Registration button */}
          <button
            onClick={() => onWantRegister && onWantRegister()}
            className="w-full py-3 rounded-lg font-bold text-amber-950 border-2 border-amber-700/45 bg-gradient-to-br from-amber-50 to-white hover:from-amber-100 hover:shadow-md transition-all flex items-center justify-center gap-2 group"
          >
            <UserCircle size={16} className="text-amber-700" />
            <span>नवीन नोंदणी करा</span>
            <ChevronRight size={14} className="text-amber-700 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <div className="text-center text-[10px] text-amber-900/70 pt-2 border-t border-amber-700/20 leading-relaxed">
            <span className="font-bold text-amber-800">नोंदणीत समाविष्ट:</span> व्यक्तीगत · ओळख (जात/गोत्र/कुलदैवत) · <span className="text-red-900">वडिलांकडे (आजोबा, वडील, आत्या, काका)</span> · <span className="text-red-900">आईकडे (आजोबा, आई, मामा, मावशी)</span> · अपेक्षा
          </div>
          <div className="text-center text-[9px] text-amber-700/60 italic pt-1">
            🛡 अॅडमिन: <span className="font-mono">admin@vivahjodani.com</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Header({ view, setView, currentUser, onSignOut }) {
  return (
    <div className="text-center mb-8 pt-2 relative">
      {currentUser && (
        <button
          onClick={() => setView("myprofile")}
          className="w-full mb-4 rounded-2xl border-2 border-amber-700/40 bg-white/85 backdrop-blur shadow-md hover:shadow-lg active:scale-[0.99] transition-all overflow-hidden group"
          style={{ background: "linear-gradient(135deg, #fef3e0 0%, rgba(255,255,255,0.92) 70%)" }}
        >
          <div className="px-4 py-2.5 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl overflow-hidden flex-shrink-0 border-2 border-amber-700/40 shadow-sm"
                 style={{ background: currentUser.gender === "मुलगा" ? "#1e4d6b" : "#8b1a1a" }}>
              {currentUser.photo
                ? <img src={currentUser.photo} alt="" className="w-full h-full object-cover" />
                : <span className="text-white text-lg flex items-center justify-center w-full h-full">{currentUser.gender === "मुलगा" ? "♂" : "♀"}</span>}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-[9px] uppercase tracking-[0.2em] text-amber-800 font-bold flex items-center gap-1">
                <UserCircle size={10} /> माझे प्रोफाइल
              </div>
              <div className="font-bold text-amber-950 text-sm truncate leading-tight">{currentUser.name}</div>
              <div className="text-[10px] text-amber-700/80 truncate flex items-center gap-1">
                <Mail size={9} /> {currentUser.email}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 flex-shrink-0">
              <button
                onClick={(e) => { e.stopPropagation(); onSignOut(); }}
                className="text-[9px] uppercase tracking-wider bg-red-900/10 hover:bg-red-900 hover:text-white text-red-900 px-2 py-0.5 rounded-full flex items-center gap-1 transition font-bold"
                title="साइन आउट"
              >
                <LogOut size={9} /> साइन आउट
              </button>
            </div>
          </div>
        </button>
      )}

      {/* Glow behind title */}
      <div
        className="absolute left-1/2 -translate-x-1/2 top-8 w-72 h-32 opacity-40 blur-3xl pointer-events-none"
        style={{ background: "radial-gradient(ellipse, #c9a22755 0%, transparent 70%)" }}
      ></div>

      <div className="relative">
        <div className="flex items-center justify-center gap-3 mb-3">
          <div className="h-px w-14 bg-gradient-to-r from-transparent to-amber-700/70"></div>
          <Sparkles size={12} className="text-amber-700 animate-pulse" />
          <span
            className="uppercase tracking-[0.4em] text-[10px] text-amber-800 font-bold"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            शुभमंगल सावधान
          </span>
          <Sparkles size={12} className="text-amber-700 animate-pulse" />
          <div className="h-px w-14 bg-gradient-to-l from-transparent to-amber-700/70"></div>
        </div>

        <CoupleIllustration />

        <h1
          className="text-5xl md:text-6xl font-bold relative"
          style={{
            background: "linear-gradient(135deg, #6b0f1a 0%, #c44d2e 45%, #b8860b 65%, #8b1a1a 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            letterSpacing: "0.01em",
            filter: "drop-shadow(0 2px 8px rgba(139,26,26,0.18))"
          }}
        >
          विवाह जोडणी
        </h1>

        <div className="flex items-center justify-center gap-3 mt-3">
          <div className="h-[1.5px] w-20 bg-gradient-to-r from-transparent via-amber-700/80 to-transparent"></div>
          <div className="relative">
            <Heart size={14} className="text-red-700 fill-red-700" />
            <div className="absolute inset-0 animate-ping">
              <Heart size={14} className="text-red-700/30 fill-red-700/30" />
            </div>
          </div>
          <div className="h-[1.5px] w-20 bg-gradient-to-l from-transparent via-amber-700/80 to-transparent"></div>
        </div>

        <p className="text-[13px] text-amber-900/80 mt-3 italic" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
          नातेसंबंधांच्या जाळ्यातून योग्य स्थळ
        </p>

        <div className="mt-3 inline-flex items-center gap-1.5 bg-gradient-to-r from-green-700 to-emerald-700 text-white text-[9px] uppercase tracking-wider px-3 py-1 rounded-full shadow-md shadow-green-700/30">
          <span className="w-1.5 h-1.5 bg-green-100 rounded-full animate-pulse"></span>
          आवृत्ती ९.१ · Razorpay test mode · live checkout
        </div>
      </div>
    </div>
  );
}

function Home({ profiles, setView, setPairMode, currentUser, interestGraph }) {
  const boys = profiles.filter((p) => p.gender === "मुलगा").length;
  const girls = profiles.filter((p) => p.gender === "मुलगी").length;

  // Platform-wide pair stats
  const stats = useMemo(() => {
    const b = profiles.filter((p) => p.gender === "मुलगा");
    const g = profiles.filter((p) => p.gender === "मुलगी");
    let networkPairs = 0, perfectionPairs = 0, topScore = 0;
    for (const bb of b) {
      for (const gg of g) {
        if (bb.gotra && gg.gotra && bb.gotra === gg.gotra) continue;
        const commons = findCommonRelatives(bb, gg);
        const score = calculateMatchScore(bb, gg, commons);
        if (commons.length > 0) networkPairs++;
        if (score >= 60) perfectionPairs++;
        if (score > topScore) topScore = score;
      }
    }
    return { networkPairs, perfectionPairs, topScore };
  }, [profiles]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="मुलांची स्थळे" value={boys} icon="♂" tint="#1e4d6b" />
        <StatCard label="मुलींची स्थळे" value={girls} icon="♀" tint="#8b1a1a" />
      </div>

      {currentUser && (
        <ActionCard
          title="माझे प्रोफाइल · ५ विभाग"
          desc={"नातेगोत्यातील · पसंती दिलेली · मिळालेली · परस्पर · विशेष रुचि"}
          icon={<UserCircle size={22} />}
          onClick={() => setView("myprofile")}
          primary
        />
      )}

      <ActionCard
        title="नवे स्थळ नोंदवा"
        desc="मुलगा / मुलगी आणि नातेवाईकांची माहिती भरा"
        icon={<Plus size={22} />}
        onClick={() => setView("add")}
      />

      <div className="flex items-center gap-2 pt-2">
        <div className="h-px flex-1 bg-amber-700/30"></div>
        <h3 className="text-[11px] font-bold text-red-900 uppercase tracking-[0.2em]">स्थळ शोध</h3>
        <div className="h-px flex-1 bg-amber-700/30"></div>
      </div>

      <div className="space-y-3">
        <FeatureCard
          icon={<Network size={20} />}
          color="#8b1a1a"
          title="नातेगोत्यातील स्थळे"
          desc="नात्यातून ओळख असलेली जुळणारी स्थळे — चौकशीसाठी मार्ग आधीच तयार"
          badge={stats.networkPairs}
          badgeLabel="जुळवण्या"
          onClick={() => { setPairMode("network"); setView("pairs"); }}
        />
        <FeatureCard
          icon={<UserCircle size={20} />}
          color="#1e4d6b"
          title="नवीन स्थळे"
          desc="अलीकडे नोंदवलेली सर्व स्थळे — संपूर्ण यादी पहा व जुळवणी करा"
          badge={profiles.length}
          badgeLabel="स्थळे"
          onClick={() => setView("list")}
        />
        <FeatureCard
          icon={<Star size={20} />}
          color="#b45309"
          title="मॅचिंग परफेक्शन"
          desc="सर्व स्थळांमधील सर्वोत्तम जुळवण्या — स्कोरनुसार क्रमवारी"
          badge={stats.topScore || 0}
          badgeLabel={stats.topScore ? "सर्वोच्च स्कोर" : "गुण"}
          onClick={() => { setPairMode("perfection"); setView("pairs"); }}
        />
      </div>

      <div className="bg-gradient-to-br from-amber-50/80 to-orange-50/80 border border-amber-700/20 rounded-lg p-4 mt-4">
        <div className="flex items-start gap-3">
          <div className="bg-amber-800 text-amber-50 w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0">?</div>
          <div className="text-[13px] text-amber-900 leading-relaxed">
            <p className="font-semibold mb-1">हे एप्लीकेशन कसे चालते?</p>
            <p>
              प्रत्येक स्थळाच्या वडिलांकडील व आईकडील नातेवाईकांची नावे, गाव, पिन कोड, जात, उपजात, कुलदैवत, गोत्र भरली जातात. AI दोन्ही कुटुंबांच्या नातेवाईकांची तुलना करून <strong>कुणामार्फत कुणाचे काय नाते आहे</strong> हे शोधते आणि स्थळे सुचवते.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureCard({ icon, color, title, desc, badge, badgeLabel, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left rounded-2xl p-5 transition-all hover:shadow-xl hover:-translate-y-0.5 active:scale-[0.99] relative overflow-hidden group border"
      style={{
        background: "linear-gradient(135deg, " + color + "08, rgba(255,255,255,0.85))",
        borderColor: color + "30",
        backdropFilter: "blur(10px)",
        boxShadow: "0 4px 16px " + color + "15, inset 0 1px 0 rgba(255,255,255,0.7)"
      }}
    >
      {/* glow on hover */}
      <div
        className="absolute -right-8 -top-8 w-32 h-32 rounded-full opacity-10 group-hover:opacity-25 blur-2xl transition-opacity duration-500"
        style={{ background: color }}
      ></div>

      <div className="flex items-start gap-3.5 relative">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 text-white shadow-lg"
          style={{
            background: "linear-gradient(135deg, " + color + ", " + color + "dd)",
            boxShadow: "0 4px 12px " + color + "50"
          }}
        >
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="font-bold text-base text-amber-950 leading-tight">{title}</div>
            <div className="flex flex-col items-end flex-shrink-0">
              <div
                className="text-2xl font-bold leading-none tracking-tight tabular-nums"
                style={{
                  background: "linear-gradient(135deg, " + color + ", " + color + "aa)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent"
                }}
              >
                {badge}
              </div>
              <div className="text-[9px] uppercase tracking-[0.15em] text-amber-900/60 mt-0.5 font-semibold">{badgeLabel}</div>
            </div>
          </div>
          <p className="text-[11.5px] text-amber-900/75 mt-1.5 leading-snug">{desc}</p>
        </div>
      </div>
      <div className="flex items-center justify-end text-[11px] mt-3 font-semibold gap-0.5" style={{ color }}>
        पहा <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
      </div>
    </button>
  );
}

function StatCard({ label, value, icon, tint }) {
  return (
    <div
      className="rounded-2xl p-5 border relative overflow-hidden group transition-all hover:scale-[1.02] hover:shadow-xl"
      style={{
        background: "linear-gradient(135deg, " + tint + "12 0%, " + tint + "04 100%), rgba(255,255,255,0.85)",
        borderColor: tint + "30",
        backdropFilter: "blur(8px)",
        boxShadow: "0 4px 16px " + tint + "12, inset 0 1px 0 rgba(255,255,255,0.6)"
      }}
    >
      <div
        className="absolute -right-6 -top-6 text-8xl opacity-[0.08] group-hover:opacity-[0.15] transition-opacity duration-500 font-bold"
        style={{ color: tint }}
      >
        {icon}
      </div>
      <div className="relative">
        <div
          className="text-4xl font-bold tracking-tight tabular-nums"
          style={{
            background: "linear-gradient(135deg, " + tint + ", " + tint + "cc)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent"
          }}
        >
          {value}
        </div>
        <div className="text-[10px] uppercase tracking-[0.18em] text-amber-900/70 mt-2 font-bold">
          {label}
        </div>
      </div>
    </div>
  );
}

function ActionCard({ title, desc, icon, onClick, primary }) {
  if (primary) {
    return (
      <button
        onClick={onClick}
        className="w-full text-left rounded-2xl p-5 transition-all hover:shadow-2xl active:scale-[0.99] flex items-center gap-4 relative overflow-hidden group"
        style={{
          background: "linear-gradient(135deg, #6b0f1a 0%, #8b1a1a 35%, #b45309 100%)",
          color: "#fef3c7",
          boxShadow: "0 8px 24px rgba(139,26,26,0.35), inset 0 1px 0 rgba(255,255,255,0.15)"
        }}
      >
        <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
             style={{ background: "linear-gradient(120deg, transparent 30%, rgba(255,255,255,0.15) 50%, transparent 70%)" }}></div>
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 bg-amber-100/20 backdrop-blur border border-amber-100/30 relative">
          {icon}
        </div>
        <div className="flex-1 relative">
          <div className="font-bold text-lg">{title}</div>
          <div className="text-xs opacity-85 mt-0.5">{desc}</div>
        </div>
        <ChevronRight size={22} className="relative" />
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className="w-full text-left rounded-2xl p-4 transition-all hover:shadow-lg active:scale-[0.99] flex items-center gap-3 bg-white/70 border-2 border-amber-700/25 text-amber-900 backdrop-blur"
    >
      <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 bg-amber-100">{icon}</div>
      <div className="flex-1">
        <div className="font-semibold text-base">{title}</div>
        <div className="text-xs opacity-70">{desc}</div>
      </div>
      <ChevronRight size={20} />
    </button>
  );
}

function ProfileForm({ onSave, onCancel }) {
  const [step, setStep] = useState(1);
  const [data, setData] = useState({
    id: "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    createdAt: new Date().toISOString(),
    name: "", gender: "मुलगा", age: "", education: "", occupation: "", height: "",
    jaat: "", upjaat: "", kuldaivat: "", gotra: "",
    state: "", district: "", taluka: "", village: "", mulGaav: "", mulGaavPin: "",
    motherMulGaav: "", motherMulGaavPin: "",
    ajobaName: "", ajobaGaav: "", ajobaPin: "", fatherName: "",
    fatherSisters: [], fatherBrothers: [], fatherBrothersWives: [],
    motherFatherName: "", motherName: "",
    motherSisters: [], motherBrothers: [],
    contact: "", notes: "", photo: "", email: "",
    educationLevel: "", educationDegree: "", educationCollege: "", educationYear: "",
    employmentType: "", jobTitle: "", companyName: "", workLocation: "",
    annualIncome: "", workExperience: "",
    expMaritalStatus: "अविवाहित", expMinAge: "", expMaxAge: "",
    expMinHeight: "", expMaxHeight: "", expComplexion: "कोणताही",
    expMinEducation: "", expOccupation: "",
    expCastePref: "त्याच जातीचे", expFinancial: "मध्यमवर्गीय",
    expNotes: ""
  });

  const set = (k, v) => setData((d) => ({ ...d, [k]: v }));

  const canSave = data.name.trim() && data.gender && data.fatherName.trim() && data.jaat.trim();

  const stepBtnCls = (active) =>
    "flex-1 py-3 text-xs font-semibold transition-all " +
    (active ? "bg-red-900 text-amber-50" : "text-amber-900/70 hover:bg-amber-100/50");

  return (
    <div className="bg-white/80 backdrop-blur rounded-lg shadow-sm border border-amber-700/20 overflow-hidden">
      <div className="flex border-b border-amber-700/20 bg-gradient-to-r from-amber-50 to-orange-50">
        {["व्यक्ती", "ओळख", "वडिलांकडे", "आईकडे", "अपेक्षा"].map((label, i) => (
          <button key={i} onClick={() => setStep(i + 1)} className={stepBtnCls(step === i + 1)}>
            {i + 1}. {label}
          </button>
        ))}
      </div>

      <div className="p-5 space-y-4">
        {step === 1 && (
          <>
            <SectionTitle>व्यक्तिगत माहिती</SectionTitle>
            <div className="flex items-center gap-3">
              {data.photo ? (
                <img src={data.photo} alt="" className="w-20 h-20 object-cover rounded-lg border-2 border-amber-700/40" />
              ) : (
                <div className="w-20 h-20 rounded-lg bg-amber-50/50 border-2 border-dashed border-amber-700/30 flex items-center justify-center text-amber-700/50">
                  <UserCircle size={32} />
                </div>
              )}
              <div className="flex-1 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-amber-900/80 font-semibold">फोटो (पर्यायी)</div>
                <div className="flex flex-wrap gap-2">
                  <label className="relative inline-flex items-center gap-1 px-3 py-1.5 bg-amber-100 border border-amber-700/30 rounded text-xs text-amber-900 hover:bg-amber-200 font-semibold cursor-pointer overflow-hidden">
                    🖼️ गॅलरी
                    <input
                      type="file"
                      accept="image/*"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={(e) => _processPhoto(e.target.files && e.target.files[0], (url) => set("photo", url))}
                    />
                  </label>
                  <label className="relative inline-flex items-center gap-1 px-3 py-1.5 bg-red-900 text-amber-50 border border-red-900 rounded text-xs hover:bg-red-800 font-semibold cursor-pointer overflow-hidden">
                    📷 कॅमेरा
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={(e) => _processPhoto(e.target.files && e.target.files[0], (url) => set("photo", url))}
                    />
                  </label>
                  {data.photo && (
                    <button
                      type="button"
                      onClick={() => set("photo", "")}
                      className="text-[11px] text-red-700 hover:underline px-2"
                    >
                      हटवा
                    </button>
                  )}
                </div>
              </div>
            </div>
            <Field label="पूर्ण नाव *" value={data.name} onChange={(v) => set("name", v)} />
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="लिंग *" value={data.gender} options={["मुलगा", "मुलगी"]} onChange={(v) => set("gender", v)} />
              <Field label="वय" value={data.age} onChange={(v) => set("age", v)} />
            </div>
            <Field label="शिक्षण" value={data.education} onChange={(v) => set("education", v)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="व्यवसाय" value={data.occupation} onChange={(v) => set("occupation", v)} />
              <Field
                label="उंची"
                value={data.height}
                onChange={(v) => {
                  const cur = data.height || "";
                  const norm = (s) => s.replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d).toString());
                  const dig = (v.length < cur.length
                    ? norm(cur).replace(/\D/g, "").slice(0, -1)
                    : norm(v).replace(/\D/g, "")
                  ).slice(0, 3);
                  set("height", !dig ? "" : dig.length === 1 ? dig + " फूट" : dig[0] + " फूट " + dig.slice(1) + " इंच");
                }}
                placeholder="उदा. 5 टाइप करा → फूट येईल"
              />
            </div>
            <Field label="संपर्क" value={data.contact} onChange={(v) => set("contact", v)} />
            <Field label="Gmail / ईमेल (login साठी)" value={data.email} onChange={(v) => set("email", v.toLowerCase())} placeholder="उदा. yourname@gmail.com" icon={<Mail size={14} />} />

            <SectionTitle>शिक्षण तपशील</SectionTitle>
            <SearchableSelect
              label="उच्च शिक्षण पातळी"
              value={data.educationLevel}
              options={[
                "१०वी पास", "१२वी पास", "डिप्लोमा (ITI/Engineering)",
                "पदवीधर (B.A./B.Com./B.Sc.)", "अभियांत्रिकी पदवी (B.E./B.Tech)",
                "वैद्यकीय पदवी (MBBS/BAMS/BHMS/BDS)", "व्यवस्थापन पदवी (B.B.A.)",
                "विधी पदवी (LL.B.)", "औषधशास्त्र (B.Pharm)", "कृषी पदवी (B.Sc. Agri)",
                "पदव्युत्तर (M.A./M.Sc./M.Com)", "अभियांत्रिकी पदव्युत्तर (M.E./M.Tech)",
                "M.B.A. / MCA / MMS", "वैद्यकीय पदव्युत्तर (M.D./M.S.)",
                "C.A. / C.S. / CFA / CMA", "विधी पदव्युत्तर (LL.M.)",
                "PhD / डॉक्टरेट", "पोस्ट-डॉक्टरेट", "इतर"
              ]}
              onChange={(v) => set("educationLevel", v)}
              placeholder="शिक्षण पातळी निवडा"
            />
            <Field
              label="पदवी / प्रमाणपत्राचे पूर्ण नाव"
              value={data.educationDegree}
              onChange={(v) => set("educationDegree", v)}
              placeholder="उदा. B.E. Computer Science, M.B.B.S."
            />
            <Field
              label="महाविद्यालय / विद्यापीठ"
              value={data.educationCollege}
              onChange={(v) => set("educationCollege", v)}
              placeholder="उदा. COEP, Pune University"
            />
            <Field
              label="उत्तीर्ण वर्ष"
              value={data.educationYear}
              onChange={(v) => set("educationYear", v.replace(/\D/g, "").slice(0, 4))}
              placeholder="उदा. २०२२"
            />

            <SectionTitle>व्यवसाय / नोकरी तपशील</SectionTitle>
            <SearchableSelect
              label="रोजगाराचा प्रकार"
              value={data.employmentType}
              options={[
                "सरकारी नोकरी (केंद्र)", "सरकारी नोकरी (राज्य)",
                "अर्ध-सरकारी / PSU (LIC, SBI, ONGC)", "खाजगी नोकरी (भारतीय कंपनी)",
                "MNC / बहुराष्ट्रीय कंपनी", "बँक / वित्तीय संस्था",
                "शिक्षक / प्राध्यापक", "स्वतःचा व्यवसाय / उद्योग",
                "स्वतंत्र व्यावसायिक (डॉक्टर/वकील/CA)", "IT / सॉफ्टवेअर",
                "शेती / कृषी व्यवसाय", "दुकानदार / व्यापारी",
                "कलाकार / पत्रकार / लेखक", "अद्याप नोकरी शोधत",
                "विद्यार्थी", "गृहिणी"
              ]}
              onChange={(v) => set("employmentType", v)}
              placeholder="रोजगार प्रकार निवडा"
            />
            <Field
              label="पद / हुद्दा"
              value={data.jobTitle}
              onChange={(v) => set("jobTitle", v)}
              placeholder="उदा. वरिष्ठ अभियंता, व्यवस्थापक"
            />
            <Field
              label="कंपनी / संस्थेचे नाव"
              value={data.companyName}
              onChange={(v) => set("companyName", v)}
              placeholder="उदा. TCS, Infosys, स्वतःचे दुकान"
            />
            <Field
              label="कामाचे ठिकाण (शहर)"
              value={data.workLocation}
              onChange={(v) => set("workLocation", v)}
              placeholder="उदा. पुणे, मुंबई, बेंगळुरू"
              icon={<MapPin size={14} />}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="अनुभव (वर्षे)"
                value={data.workExperience}
                onChange={(v) => set("workExperience", v.replace(/\D/g, "").slice(0, 2))}
                placeholder="उदा. ३"
              />
              <SearchableSelect
                label="वार्षिक उत्पन्न"
                value={data.annualIncome}
                options={[
                  "३ लाखांपर्यंत", "३ – ५ लाख", "५ – ८ लाख",
                  "८ – १२ लाख", "१२ – २० लाख", "२० – ३५ लाख",
                  "३५ – ५० लाख", "५० लाख – १ कोटी", "१ कोटी पेक्षा अधिक",
                  "उघड करायचे नाही"
                ]}
                onChange={(v) => set("annualIncome", v)}
                placeholder="निवडा"
              />
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <SectionTitle>जात व कुळ ओळख</SectionTitle>
            <SearchableSelect
              label="जात *"
              value={data.jaat}
              options={CASTES}
              onChange={(v) => setData((d) => ({ ...d, jaat: v, upjaat: "", gotra: "" }))}
              placeholder="जात निवडा"
            />
            <SearchableSelect
              label="उपजात"
              value={data.upjaat}
              options={SUBCASTES[data.jaat] || []}
              onChange={(v) => set("upjaat", v)}
              placeholder={data.jaat ? "उपजात निवडा" : "आधी जात निवडा"}
              disabled={!data.jaat}
            />
            <SearchableSelect
              label="कुलदैवत"
              value={data.kuldaivat}
              options={KULDAIVATS}
              onChange={(v) => set("kuldaivat", v)}
              placeholder="कुलदैवत निवडा"
            />
            <SearchableSelect
              label="गोत्र / देवक"
              value={data.gotra}
              options={GOTRAS[data.jaat] || GOTRAS._default}
              onChange={(v) => set("gotra", v)}
              placeholder="गोत्र निवडा"
            />

            <SectionTitle>मूळ गाव</SectionTitle>
            <SearchableSelect
              label="राज्य"
              value={data.state}
              options={Object.keys(LOCATIONS)}
              onChange={(v) => setData((d) => ({ ...d, state: v, district: "", taluka: "", village: "", mulGaav: v }))}
              placeholder="राज्य निवडा"
              icon={<MapPin size={14} />}
            />
            <SearchableSelect
              label="जिल्हा"
              value={data.district}
              options={Object.keys(LOCATIONS[data.state] || {})}
              onChange={(v) => setData((d) => ({ ...d, district: v, taluka: "", village: "", mulGaav: [v, d.state].filter(Boolean).join(", ") }))}
              placeholder={data.state ? "जिल्हा निवडा" : "आधी राज्य निवडा"}
              disabled={!data.state}
            />
            <SearchableSelect
              label="तालुका"
              value={data.taluka}
              options={(LOCATIONS[data.state] && LOCATIONS[data.state][data.district]) || []}
              onChange={(v) => setData((d) => ({ ...d, taluka: v, village: "", mulGaav: [v, d.district, d.state].filter(Boolean).join(", ") }))}
              placeholder={data.district ? "तालुका निवडा" : "आधी जिल्हा निवडा"}
              disabled={!data.district}
            />
            <Field
              label="गाव"
              value={data.village}
              onChange={(v) => setData((d) => ({ ...d, village: v, mulGaav: [v, d.taluka, d.district, d.state].filter(Boolean).join(", ") }))}
              placeholder={data.taluka ? "गावाचे नाव टाइप करा" : "आधी तालुका निवडा"}
            />
            <Field
              label="मूळ गावाचा पिन कोड"
              value={data.mulGaavPin}
              onChange={(v) => {
                const pin = v.replace(/\D/g, "").slice(0, 6);
                set("mulGaavPin", pin);
                if (pin.length === 6 && !data.village) {
                  fetchVillage(pin).then((vv) => {
                    if (vv)
                      setData((d) => ({
                        ...d,
                        village: d.village || vv,
                        mulGaav: [d.village || vv, d.taluka, d.district, d.state].filter(Boolean).join(", ")
                      }));
                  });
                }
              }}
              placeholder="६ अंकी पिन कोड — अचूक नातेजुळवणीसाठी"
            />

            {data.mulGaav && (
              <div className="bg-amber-100/60 border border-amber-700/30 rounded p-2 text-xs text-amber-950">
                <span className="text-amber-700 font-semibold">पूर्ण पत्ता: </span>
                {data.mulGaav}{data.mulGaavPin ? " — " + data.mulGaavPin : ""}
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <SectionTitle>वडिलांकडील नातेवाईक</SectionTitle>
            <div className="bg-amber-100/60 border border-amber-700/30 rounded p-2.5 text-[11px] text-amber-950 leading-relaxed mb-2">
              <strong className="text-red-900">महत्त्वाचे:</strong> प्रत्येक नातेवाईकाचे गाव व पिन कोड लिहिल्यास AI नाते अचूक ओळखते. <span className="text-amber-800">+ जोडा</span> बटण वापरून हवे तितके नातेवाईक भरा.
            </div>
            <Field label="आजोबांचे (वडिलांचे वडील) पूर्ण नाव" value={data.ajobaName} onChange={(v) => set("ajobaName", v)} />
            <div className="grid grid-cols-5 gap-2">
              <div className="col-span-3">
                <Field
                  label="आजोबांचे गाव"
                  value={data.ajobaGaav}
                  onChange={(v) => set("ajobaGaav", v)}
                  placeholder="गाव टाइप करा किंवा पिन कोडावरून येईल"
                />
              </div>
              <div className="col-span-2">
                <Field
                  label="पिन कोड"
                  value={data.ajobaPin}
                  onChange={(v) => {
                    const pin = v.replace(/\D/g, "").slice(0, 6);
                    set("ajobaPin", pin);
                    if (pin.length === 6 && !data.ajobaGaav) {
                      fetchVillage(pin).then((vv) => vv && set("ajobaGaav", vv));
                    }
                  }}
                  placeholder="६ अंक"
                />
              </div>
            </div>
            <Field label="वडिलांचे पूर्ण नाव *" value={data.fatherName} onChange={(v) => set("fatherName", v)} />
            <RelativeBlock
              label="वडिलांच्या बहिणी (आत्या)"
              hint="विवाहोत्तर नाव व सासरचे गाव — सासरचा पिन कोड लिहिल्यास नाते लगेच जुळते"
              value={data.fatherSisters}
              onChange={(v) => set("fatherSisters", v)}
            />
            <RelativeBlock
              label="वडिलांचे भाऊ (काका)"
              hint="वेगळे राहत असल्यास त्यांचे गाव व पिन; नसल्यास वडिलांचेच गाव वापरले जाईल"
              value={data.fatherBrothers}
              onChange={(v) => set("fatherBrothers", v)}
            />
            <RelativeBlock
              label="काकू — माहेरचे नाव"
              hint="विवाहाआधीचे नाव व माहेरचे गाव/पिन"
              value={data.fatherBrothersWives}
              onChange={(v) => set("fatherBrothersWives", v)}
            />
          </>
        )}

        {step === 4 && (
          <>
            <SectionTitle>आईकडील नातेवाईक</SectionTitle>
            <div className="grid grid-cols-5 gap-2">
              <div className="col-span-3">
                <Field
                  label="आईचे माहेरगाव"
                  value={data.motherMulGaav}
                  onChange={(v) => set("motherMulGaav", v)}
                  placeholder="उदा. वडगाव, ता. हवेली, जि. पुणे"
                  icon={<MapPin size={14} />}
                />
              </div>
              <div className="col-span-2">
                <Field
                  label="पिन कोड"
                  value={data.motherMulGaavPin}
                  onChange={(v) => {
                    const pin = v.replace(/\D/g, "").slice(0, 6);
                    set("motherMulGaavPin", pin);
                    if (pin.length === 6 && !data.motherMulGaav) {
                      fetchVillage(pin).then((vv) => vv && set("motherMulGaav", vv));
                    }
                  }}
                  placeholder="६ अंक"
                />
              </div>
            </div>
            <Field label="आजोबांचे (आईचे वडील) पूर्ण नाव" value={data.motherFatherName} onChange={(v) => set("motherFatherName", v)} placeholder="गाव/पिन = आईचे माहेरगाव" />
            <Field label="आईचे माहेरचे नाव" value={data.motherName} onChange={(v) => set("motherName", v)} />
            <RelativeBlock
              label="आईच्या बहिणी (मावशी)"
              hint="विवाहोत्तर नाव व सासरचे गाव/पिन"
              value={data.motherSisters}
              onChange={(v) => set("motherSisters", v)}
            />
            <RelativeBlock
              label="आईचे भाऊ (मामा)"
              hint="वेगळे राहत असल्यास त्यांचे गाव/पिन; नसल्यास आईचे माहेरगाव वापरले जाईल"
              value={data.motherBrothers}
              onChange={(v) => set("motherBrothers", v)}
            />
            <Field label="अधिक टीप / अपेक्षा" value={data.notes} onChange={(v) => set("notes", v)} textarea />
          </>
        )}

        {step === 5 && (
          <>
            <SectionTitle>अपेक्षित जोडीदार</SectionTitle>
            <div className="bg-amber-100/60 border border-amber-700/30 rounded p-2.5 text-[11px] text-amber-950 leading-relaxed mb-2">
              <strong className="text-red-900">तुमच्या {data.gender === "मुलगा" ? "मुलासाठी मुलगी" : "मुलीसाठी मुलगा"}</strong> कशी हवी? तपशीलवार लिहिल्यास AI व जुळवणी अधिक अचूक होते.
            </div>

            <SearchableSelect
              label="वैवाहिक स्थिती"
              value={data.expMaritalStatus}
              options={["अविवाहित", "घटस्फोटीत चालेल", "विधवा / विधुर चालेल", "कोणतीही स्थिती चालेल"]}
              onChange={(v) => set("expMaritalStatus", v)}
            />

            <div className="grid grid-cols-2 gap-3">
              <Field label="वय किमान (वर्षे)" value={data.expMinAge} onChange={(v) => set("expMinAge", v.replace(/\D/g, "").slice(0, 2))} placeholder="२२" />
              <Field label="वय कमाल (वर्षे)" value={data.expMaxAge} onChange={(v) => set("expMaxAge", v.replace(/\D/g, "").slice(0, 2))} placeholder="२८" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="उंची किमान" value={data.expMinHeight} onChange={(v) => set("expMinHeight", v)} placeholder="उदा. ५ फूट २ इंच" />
              <Field label="उंची कमाल" value={data.expMaxHeight} onChange={(v) => set("expMaxHeight", v)} placeholder="उदा. ५ फूट ८ इंच" />
            </div>

            <SearchableSelect
              label="रंगरूप अपेक्षा"
              value={data.expComplexion}
              options={["गोरा / गोरी", "उजळ रंग", "निमगोरा / निमगोरी", "सावळा / सावळी", "कोणताही रंग चालेल"]}
              onChange={(v) => set("expComplexion", v)}
            />

            <SearchableSelect
              label="किमान शिक्षण"
              value={data.expMinEducation}
              options={["१०वी पास", "१२वी पास", "पदवीधर (कोणतीही शाखा)", "अभियांत्रिकी पदवी (B.E./B.Tech)", "वैद्यकीय (MBBS/BAMS)", "पदव्युत्तर (M.A./M.Sc./M.Com)", "M.B.A./CA/CS", "PhD/डॉक्टरेट", "कोणतेही शिक्षण चालेल"]}
              onChange={(v) => set("expMinEducation", v)}
              placeholder="शिक्षण निवडा"
            />

            <SearchableSelect
              label="व्यवसायिक अपेक्षा"
              value={data.expOccupation}
              options={["सरकारी नोकरी", "खाजगी कंपनीतील नोकरी", "बँक / वित्तीय क्षेत्र", "शिक्षक / प्राध्यापक", "डॉक्टर / वैद्यकीय व्यवसाय", "अभियंता / IT", "वकील / न्यायालयीन", "स्वतःचा व्यवसाय / उद्योजक", "शेती / कृषी व्यवसाय", "गृहिणी (मुलींसाठी)", "कोणताही व्यवसाय चालेल"]}
              onChange={(v) => set("expOccupation", v)}
              placeholder="व्यवसाय निवडा"
            />

            <SearchableSelect
              label="जात अपेक्षा"
              value={data.expCastePref}
              options={["फक्त त्याच जातीचे (" + (data.jaat || "स्व-जातीचे") + ")", "त्याच जात व उपजातीचे", "जवळच्या जातीचे चालेल", "कोणत्याही जातीचे चालेल"]}
              onChange={(v) => set("expCastePref", v)}
            />

            <SearchableSelect
              label="आर्थिक अपेक्षा (कुटुंब)"
              value={data.expFinancial}
              options={["सामान्य कुटुंब", "मध्यमवर्गीय", "उच्च मध्यमवर्गीय", "श्रीमंत / उद्योजक कुटुंब", "आर्थिक स्थिती दुय्यम — स्वभाव महत्त्वाचा"]}
              onChange={(v) => set("expFinancial", v)}
            />

            <Field
              label="अधिक विशेष अपेक्षा"
              value={data.expNotes}
              onChange={(v) => set("expNotes", v)}
              placeholder="स्वभाव, कुटुंब वातावरण, राहण्याचे ठिकाण, छंद, धार्मिक अपेक्षा इ."
              textarea
            />
          </>
        )}
      </div>

      <div className="flex border-t border-amber-700/20 bg-amber-50/50">
        <button
          onClick={() => (step > 1 ? setStep(step - 1) : onCancel())}
          className="flex-1 py-3 text-amber-900 font-semibold text-sm hover:bg-amber-100/50"
        >
          {step > 1 ? "← मागे" : "रद्द"}
        </button>
        {step < 5 ? (
          <button onClick={() => setStep(step + 1)} className="flex-1 py-3 bg-red-900 text-amber-50 font-semibold text-sm hover:bg-red-800">
            पुढे →
          </button>
        ) : (
          <button
            disabled={!canSave}
            onClick={() => onSave(data)}
            className="flex-1 py-3 bg-gradient-to-r from-red-900 to-amber-800 text-amber-50 font-semibold text-sm disabled:opacity-50"
          >
            <Check size={14} className="inline mr-1" /> स्थळ नोंदवा
          </button>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <div className="h-px flex-1 bg-amber-700/30"></div>
      <h3 className="text-sm font-bold text-red-900 uppercase tracking-wider">{children}</h3>
      <div className="h-px flex-1 bg-amber-700/30"></div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, textarea, icon }) {
  const cls = "w-full mt-1 px-3 py-2 bg-amber-50/50 border border-amber-700/30 rounded text-sm text-amber-950 focus:outline-none focus:border-red-900 focus:bg-white";
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-wider text-amber-900/80 font-semibold flex items-center gap-1">
        {icon} {label}
      </span>
      {textarea ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={2} className={cls} />
      ) : (
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cls} />
      )}
    </label>
  );
}

function SelectField({ label, value, options, onChange }) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-wider text-amber-900/80 font-semibold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full mt-1 px-3 py-2 bg-amber-50/50 border border-amber-700/30 rounded text-sm text-amber-950"
      >
        {options.map((o) => (<option key={o} value={o}>{o}</option>))}
      </select>
    </label>
  );
}

function RelativeBlock({ label, hint, value, onChange }) {
  const items = Array.isArray(value) ? value : [];
  const update = (i, k, v) => {
    const next = items.map((it, idx) => (idx === i ? { ...it, [k]: v } : it));
    onChange(next);
  };
  const add = () => onChange([...items, { name: "", gaon: "", pincode: "" }]);
  const remove = (i) => onChange(items.filter((_, idx) => idx !== i));

  return (
    <div className="bg-amber-50/40 border-2 border-amber-700/20 rounded-lg p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider text-amber-900/80 font-bold">{label}</span>
        <button type="button" onClick={add} className="text-[11px] bg-red-900 text-amber-50 px-2 py-0.5 rounded font-semibold">+ जोडा</button>
      </div>
      {hint && <p className="text-[10px] text-amber-700/80 italic leading-tight">{hint}</p>}
      {items.length === 0 && (
        <button type="button" onClick={add} className="w-full py-2.5 border-2 border-dashed border-amber-700/30 rounded text-xs text-amber-700/80 hover:bg-amber-50">
          + पहिला नातेवाईक जोडा
        </button>
      )}
      {items.map((it, i) => (
        <div key={i} className="bg-white rounded border border-amber-700/20 p-2">
          <div className="flex items-center gap-1.5 mb-1.5">
            <span className="text-[9px] bg-amber-700 text-amber-50 px-1.5 py-0.5 rounded font-bold">#{i + 1}</span>
            <input
              value={it.name || ""}
              onChange={(e) => update(i, "name", e.target.value)}
              placeholder="पूर्ण नाव"
              className="flex-1 px-2 py-1 text-sm text-amber-950 bg-transparent border-b border-amber-700/20 focus:outline-none focus:border-red-900"
            />
            <button type="button" onClick={() => remove(i)} className="text-red-700 hover:bg-red-50 w-6 h-6 rounded text-lg leading-none">×</button>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            <input
              value={it.gaon || ""}
              onChange={(e) => update(i, "gaon", e.target.value)}
              placeholder="गाव"
              className="col-span-3 px-2 py-1 text-xs text-amber-950 bg-amber-50/60 border border-amber-700/20 rounded focus:outline-none focus:border-red-900"
            />
            <input
              value={it.pincode || ""}
              onChange={(e) => {
                const pin = e.target.value.replace(/\D/g, "").slice(0, 6);
                update(i, "pincode", pin);
                if (pin.length === 6 && !it.gaon) {
                  fetchVillage(pin).then((v) => v && update(i, "gaon", v));
                }
              }}
              placeholder="पिन कोड"
              inputMode="numeric"
              className="col-span-2 px-2 py-1 text-xs text-amber-950 bg-amber-50/60 border border-amber-700/20 rounded focus:outline-none focus:border-red-900"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function ProfileList({ profiles, onPick, onDelete }) {
  const [filter, setFilter] = useState("सर्व");
  const [q, setQ] = useState("");

  const filtered = profiles.filter((p) => {
    if (filter !== "सर्व" && p.gender !== filter) return false;
    if (q && !p.name.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  if (profiles.length === 0)
    return (
      <div className="bg-white/70 rounded-lg p-8 text-center border border-amber-700/20">
        <UserCircle size={48} className="mx-auto text-amber-700/50 mb-3" />
        <p className="text-amber-900 font-semibold">अद्याप कोणतेही स्थळ नाही</p>
        <p className="text-xs text-amber-900/70 mt-1">'नवे स्थळ नोंदवा' पासून सुरुवात करा</p>
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="bg-white/70 rounded-lg p-3 border border-amber-700/20 flex gap-2 items-center">
        <Search size={16} className="text-amber-800" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="नावाने शोधा..."
          className="flex-1 bg-transparent text-sm focus:outline-none text-amber-950"
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="text-xs bg-amber-50 border border-amber-700/30 rounded px-2 py-1">
          <option>सर्व</option>
          <option>मुलगा</option>
          <option>मुलगी</option>
        </select>
      </div>

      {filtered.map((p) => (
        <ProfileCard key={p.id} p={p} onPick={() => onPick(p)} onDelete={() => onDelete(p.id)} />
      ))}
    </div>
  );
}

function ProfileCard({ p, onPick, onDelete }) {
  const isBoy = p.gender === "मुलगा";
  return (
    <div
      className="rounded-lg overflow-hidden border-2 transition-all hover:shadow-md"
      style={{ background: "rgba(255,255,255,0.85)", borderColor: isBoy ? "#1e4d6b40" : "#8b1a1a40" }}
    >
      <div
        className="px-4 py-3 flex items-center gap-3"
        style={{ background: isBoy ? "linear-gradient(to right, #1e4d6b15, transparent)" : "linear-gradient(to right, #8b1a1a15, transparent)" }}
      >
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center text-2xl text-white flex-shrink-0 overflow-hidden"
          style={{ background: isBoy ? "#1e4d6b" : "#8b1a1a" }}
        >
          {p.photo ? <img src={p.photo} alt="" className="w-full h-full object-cover" /> : (isBoy ? "♂" : "♀")}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-amber-950 truncate">{p.name}</div>
          <div className="text-xs text-amber-900/70 truncate">
            {[p.age && (p.age + " वर्षे"), p.education, p.occupation].filter(Boolean).join(" • ")}
          </div>
        </div>
      </div>
      <div className="px-4 pb-3 grid grid-cols-2 gap-2 text-[11px] text-amber-900">
        {p.jaat && (
          <Tag><Award size={10} /> {p.jaat}{p.upjaat ? " (" + p.upjaat + ")" : ""}</Tag>
        )}
        {p.mulGaav && (<Tag><MapPin size={10} /> {p.mulGaav}</Tag>)}
        {p.kuldaivat && (<Tag><Star size={10} /> {p.kuldaivat}</Tag>)}
        {p.gotra && (<Tag><BookOpen size={10} /> {p.gotra}</Tag>)}
      </div>
      <div className="flex border-t border-amber-700/10">
        <button onClick={onPick} className="flex-1 py-2 text-xs font-semibold bg-gradient-to-r from-red-900 to-amber-800 text-amber-50 hover:opacity-90">
          <Heart size={12} className="inline mr-1" /> स्थळे सुचवा
        </button>
        <button onClick={onDelete} className="px-4 py-2 text-red-900 hover:bg-red-50">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function Tag({ children }) {
  return (
    <span className="bg-amber-100/60 px-2 py-1 rounded inline-flex items-center gap-1 truncate">
      {children}
    </span>
  );
}

function MatchView({ profile, allProfiles, onBack, onShowTree }) {
  const matches = useMemo(() => {
    const target = profile.gender === "मुलगा" ? "मुलगी" : "मुलगा";
    return allProfiles
      .filter((o) => o.id !== profile.id && o.gender === target)
      .map((o) => {
        const commons = findCommonRelatives(profile, o);
        return {
          other: o,
          commons,
          score: calculateMatchScore(profile, o, commons),
          sameGotra: profile.gotra && o.gotra && profile.gotra === o.gotra
        };
      })
      .filter((m) => !m.sameGotra)
      .sort((a, b) => {
        if (a.commons.length !== b.commons.length) return b.commons.length - a.commons.length;
        return b.score - a.score;
      });
  }, [profile, allProfiles]);

  const networked = matches.filter((m) => m.commons.length > 0);
  const others = matches.filter((m) => m.commons.length === 0);

  return (
    <div>
      <button onClick={onBack} className="text-sm text-amber-800 mb-3 flex items-center gap-1">
        <ArrowLeft size={14} /> स्थळ यादीकडे
      </button>

      <div className="bg-gradient-to-br from-red-900 to-amber-800 rounded-lg p-4 text-amber-50 mb-4">
        <div className="text-[10px] uppercase tracking-wider opacity-80">सुचविलेली स्थळे — हेतू</div>
        <div className="text-xl font-bold mt-1">{profile.name}</div>
        <div className="text-xs opacity-90 mt-0.5">
          {profile.gender} • {profile.jaat}{profile.upjaat ? " (" + profile.upjaat + ")" : ""} • {profile.mulGaav}
        </div>
      </div>

      {networked.length > 0 && (
        <>
          <div className="flex items-center gap-2 mb-2">
            <Network size={16} className="text-red-900" />
            <h3 className="text-sm font-bold text-red-900">नातेवाईकांच्या जाळ्यातून ({networked.length})</h3>
          </div>
          <p className="text-[11px] text-amber-900/70 italic mb-3">
            ज्या स्थळांचे नातेवाईक तुमच्या नातेवाईकांत आहेत — ओळख-पाळख आधीच आहे
          </p>
          <div className="space-y-3 mb-6">
            {networked.map((m) => (
              <MatchCard key={m.other.id} m={m} profile={profile} onShowTree={() => onShowTree(m.other)} />
            ))}
          </div>
        </>
      )}

      {others.length > 0 && (
        <>
          <div className="flex items-center gap-2 mb-2 mt-6">
            <Eye size={16} className="text-amber-700" />
            <h3 className="text-sm font-bold text-amber-800">इतर सुसंगत स्थळे ({others.length})</h3>
          </div>
          <div className="space-y-3">
            {others.slice(0, 10).map((m) => (
              <MatchCard key={m.other.id} m={m} profile={profile} onShowTree={() => onShowTree(m.other)} />
            ))}
          </div>
        </>
      )}

      {matches.length === 0 && (
        <div className="bg-white/70 rounded-lg p-6 text-center border border-amber-700/20">
          <p className="text-amber-900">सध्या कोणतीही जुळणारी स्थळे आढळली नाहीत</p>
          <p className="text-xs text-amber-900/70 mt-1">अधिक स्थळे नोंदवल्यानंतर AI अधिक चांगल्या सूचना देईल</p>
        </div>
      )}
    </div>
  );
}

function MatchCard({ m, profile, onShowTree }) {
  const [aiOpen, setAiOpen] = useState(false);
  const isBoy = m.other.gender === "मुलगा";
  return (
    <div className="bg-white/85 rounded-lg border-2 border-amber-700/20 overflow-hidden">
      <div className="p-3 flex items-center gap-3">
        <div className="w-11 h-11 rounded-full flex items-center justify-center text-xl text-white overflow-hidden" style={{ background: isBoy ? "#1e4d6b" : "#8b1a1a" }}>
          {m.other.photo ? <img src={m.other.photo} alt="" className="w-full h-full object-cover" /> : (isBoy ? "♂" : "♀")}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-amber-950 truncate">{m.other.name}</div>
          <div className="text-[11px] text-amber-900/70 truncate">
            {m.other.age && (m.other.age + " वर्षे • ")}{m.other.mulGaav}{m.other.upjaat ? " • " + m.other.upjaat : ""}
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-red-900">{m.score}</div>
          <div className="text-[9px] uppercase tracking-wider text-amber-900/70">गुण</div>
        </div>
      </div>

      {m.commons.length > 0 && (
        <div className="px-3 pb-2">
          <div className="bg-gradient-to-r from-amber-100/80 to-orange-100/80 rounded px-3 py-2 border border-amber-700/30">
            <div className="text-[10px] uppercase tracking-wider text-red-900 font-bold mb-1 flex items-center gap-1">
              <Users size={10} /> सामायिक नातेवाईक ({m.commons.length})
            </div>
            {m.commons.slice(0, 3).map((c, i) => (
              <div key={i} className="text-xs text-amber-950">
                <span className="font-semibold">{c.name}</span>
                {c.pincodeMatch ? (
                  <span className="ml-1 text-[9px] bg-green-800 text-white px-1.5 py-0.5 rounded uppercase tracking-wider">पिन ✓ पडताळले</span>
                ) : c.gaonMatch ? (
                  <span className="ml-1 text-[9px] bg-amber-700 text-white px-1.5 py-0.5 rounded uppercase tracking-wider">गाव जुळले</span>
                ) : null}
                <span className="text-amber-800/70 text-[11px]"> — {profile.name}चे {c.roleA}{c.gaonA ? " (" + c.gaonA + (c.pincodeA ? "-" + c.pincodeA : "") + ")" : ""}, {m.other.name}चे {c.roleB}{c.gaonB ? " (" + c.gaonB + (c.pincodeB ? "-" + c.pincodeB : "") + ")" : ""}</span>
              </div>
            ))}
            {m.commons.length > 3 && (
              <div className="text-[10px] text-amber-700 mt-1">+ आणखी {m.commons.length - 3} सामायिक नातेवाईक</div>
            )}
          </div>
        </div>
      )}

      <div className="flex border-t border-amber-700/10">
        <button onClick={onShowTree} className="flex-1 py-2 text-xs font-semibold text-red-900 hover:bg-red-50 flex items-center justify-center gap-1">
          <GitBranch size={12} /> रिलेशन ट्री
        </button>
        <div className="w-px bg-amber-700/20"></div>
        <button onClick={() => setAiOpen(!aiOpen)} className="flex-1 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center justify-center gap-1">
          <Sparkles size={12} /> AI विश्लेषण
        </button>
      </div>

      {aiOpen && <AIInsight a={profile} b={m.other} commons={m.commons} score={m.score} />}
    </div>
  );
}

function AIInsight({ a, b, commons, score, mode = "match" }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  // Match mode = auto-fetch (existing behavior); Relation mode = button-triggered
  const [started, setStarted] = useState(mode !== "relation");

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setErr(null);
        // Cache key by profile pair + mode → avoid duplicate API calls
        const cacheKey = (a.id || a.name) + "|" + (b.id || b.name) + "|" + mode;
        if (AI_CACHE[cacheKey]) {
          setText(AI_CACHE[cacheKey]);
          setLoading(false);
          return;
        }
        const summary =
          "स्थळ १: " + a.name + " (" + a.gender + "), जात: " + a.jaat +
          ", उपजात: " + (a.upjaat || "-") + ", कुलदैवत: " + (a.kuldaivat || "-") +
          ", गोत्र: " + (a.gotra || "-") + ", मूळ गाव: " + (a.mulGaav || "-") +
          ", वडील: " + a.fatherName + ".\n" +
          "स्थळ २: " + b.name + " (" + b.gender + "), जात: " + b.jaat +
          ", उपजात: " + (b.upjaat || "-") + ", कुलदैवत: " + (b.kuldaivat || "-") +
          ", गोत्र: " + (b.gotra || "-") + ", मूळ गाव: " + (b.mulGaav || "-") +
          ", वडील: " + b.fatherName + ".\n" +
          "सामायिक नातेवाईक: " +
          (commons.length > 0
            ? commons.map((c) => c.name + " [" + a.name + "चे " + c.roleA + (c.gaonA ? " (" + c.gaonA + (c.pincodeA ? ", पिन " + c.pincodeA : "") + ")" : "") + ", " + b.name + "चे " + c.roleB + (c.gaonB ? " (" + c.gaonB + (c.pincodeB ? ", पिन " + c.pincodeB : "") + ")" : "") + " — विश्वासार्हता: " + c.confidence + (c.pincodeMatch ? " (पिन पडताळले)" : c.gaonMatch ? " (गाव जुळले)" : "") + "]").join("; ")
            : "नाही") + ".\n" +
          "जुळवणी गुण: " + score + "/100.";

        const prompt = mode === "relation"
          ? ("तुम्ही एक अनुभवी मराठी कुटुंब-नातेसंबंध तज्ञ आहात (genealogy expert). खालील दोन कुटुंबांचा डेटा पाहून, ही दोन व्यक्ती कोणत्या मार्गाने एकमेकांशी जोडली जातात हे विस्तृतपणे समजावून सांगा. " +
            "उत्तर मराठीत मुद्देसूद, स्पष्ट विभागांत द्या:\n\n" +
            "**१. सामायिक व्यक्तीमार्फत ओळख:** कोणत्या सामायिक व्यक्तीद्वारे दोन कुटुंबे जोडली आहेत व त्यांची भूमिका.\n" +
            "**२. नात्याची जवळीक:** हे नाते किती जवळचे (पहिले चुलत, दूरचे, फक्त शेजार-ओळख).\n" +
            "**३. विवाहासाठी सल्ला:** हे नाते सोयीचे आहे की रक्तसंबंधाची काळजी घ्यायला हवी.\n" +
            "**४. चौकशीचा मार्ग:** सामायिक व्यक्तीशी कसा संपर्क साधावा.\n\n" +
            "ज्योतिष/भविष्य नाही — फक्त व्यावहारिक तज्ञ सल्ला.\n\n" + summary)
          : ("तुम्ही एक अनुभवी मराठी विवाह सल्लागार आहात. खालील दोन स्थळांचे संक्षिप्त विश्लेषण मराठीत द्या (४-५ ओळींत). सकारात्मक मुद्दे, खबरदारी आणि नातेवाईकांच्या ओळखीतून कशी चौकशी करावी हे सांगा. ज्योतिष किंवा भविष्य सांगू नका — फक्त व्यवहार्य सल्ला.\n\n" + summary);

        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 1000,
            messages: [{ role: "user", content: prompt }]
          })
        });
        if (!res.ok) {
          if (res.status === 429) {
            throw new Error("रेट लिमिट गाठली — कृपया १-२ मिनिटांनी पुन्हा प्रयत्न करा (हा एप्लीकेशनचा प्रश्न नाही, AI सर्वरचा आहे)");
          }
          const t = await res.text().catch(() => "");
          throw new Error("API " + res.status + ": " + t.slice(0, 150));
        }
        const data = await res.json();
        if (cancelled) return;
        const txt = (data.content || []).map((c) => c.text || "").join("\n").trim();
        const finalTxt = txt || "विश्लेषण मिळाले नाही.";
        AI_CACHE[(a.id || a.name) + "|" + (b.id || b.name) + "|" + mode] = finalTxt;
        setText(finalTxt);
      } catch (e) {
        if (!cancelled) {
          // API failure → show local rule-based analysis (does NOT need network)
          const local = generateLocalAnalysis(a, b, commons, score);
          const note = "⚠ *AI सर्वर तात्पुरते अनुपलब्ध* (" + String((e && e.message) || e).slice(0, 80) + "). खाली नियम-आधारित तज्ञ विश्लेषण दाखवले आहे — हे app च्या आत स्थानिकरित्या तयार होते, कोणत्याही internet ची गरज नाही.\n\n";
          setText(note + local);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [started]);

  // Highlight common relative names + section markers in AI text
  const renderRich = (txt) => {
    if (!txt) return null;
    const names = commons.map((c) => c.name).filter((n) => n && n.length > 2);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tokens = ["\\*\\*[^*]+\\*\\*", ...names.map(esc)];
    const pattern = new RegExp("(" + tokens.join("|") + ")", "g");
    const parts = txt.split(pattern);
    return parts.map((p, i) => {
      if (!p) return null;
      if (/^\*\*[^*]+\*\*$/.test(p))
        return <strong key={i} className="text-red-900 block mt-2">{p.replace(/\*\*/g, "")}</strong>;
      if (names.some((n) => normalizeName(n) === normalizeName(p)))
        return <mark key={i} className="bg-amber-200 text-red-900 font-bold px-1 rounded">{p}</mark>;
      return <React.Fragment key={i}>{p}</React.Fragment>;
    });
  };

  const retry = () => { setStarted(false); setTimeout(() => setStarted(true), 30); };
  const heading = mode === "relation" ? "AI नातेसंबंध तज्ञ विश्लेषण" : "AI सल्लागार विश्लेषण";

  return (
    <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-t border-amber-700/20 p-3">
      <div className="text-[10px] uppercase tracking-wider text-red-900 font-bold mb-2 flex items-center gap-1">
        <Sparkles size={10} /> {heading}
      </div>
      {!started ? (
        <button
          onClick={() => setStarted(true)}
          className="w-full py-3 bg-gradient-to-r from-red-900 to-amber-800 text-amber-50 rounded font-bold text-sm flex items-center justify-center gap-2 hover:opacity-90 shadow"
        >
          <Sparkles size={14} /> विश्लेषण सुरू करा
        </button>
      ) : loading ? (
        <div className="text-xs text-amber-800 flex items-center gap-2 py-2">
          <Loader2 size={14} className="animate-spin" /> AI तज्ञ विचार करत आहे...
        </div>
      ) : err ? (
        <div className="space-y-2">
          <div className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded p-2 break-words font-mono">
            <strong>एरर:</strong> {err}
          </div>
          <button onClick={retry} className="text-xs bg-red-900 text-amber-50 px-3 py-1.5 rounded font-semibold">
            पुन्हा प्रयत्न करा
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-[13px] text-amber-950 leading-relaxed whitespace-pre-wrap">
            {renderRich(text)}
          </div>
          <button onClick={retry} className="text-[10px] text-amber-700 hover:text-red-900 underline">
            पुन्हा विश्लेषण
          </button>
        </div>
      )}
    </div>
  );
}

function PairsView({ mode, profiles, onBack, onPickPair }) {
  const pairs = useMemo(() => {
    const boys = profiles.filter((p) => p.gender === "मुलगा");
    const girls = profiles.filter((p) => p.gender === "मुलगी");
    const all = [];
    for (const b of boys) {
      for (const g of girls) {
        if (b.gotra && g.gotra && b.gotra === g.gotra) continue;
        const commons = findCommonRelatives(b, g);
        const score = calculateMatchScore(b, g, commons);
        const verified = commons.filter((c) => c.pincodeMatch).length;
        all.push({ b, g, commons, score, verified });
      }
    }
    if (mode === "network") {
      return all
        .filter((p) => p.commons.length > 0)
        .sort((a, b) =>
          (b.verified - a.verified) ||
          (b.commons.length - a.commons.length) ||
          (b.score - a.score)
        );
    }
    return all.sort((a, b) => b.score - a.score);
  }, [profiles, mode]);

  const isNetwork = mode === "network";
  const title = isNetwork ? "नातेगोत्यातील स्थळे" : "मॅचिंग परफेक्शन";
  const subtitle = isNetwork
    ? "नात्यातून ओळख असलेल्या जुळणाऱ्या जोडण्या"
    : "एकूण स्कोरनुसार सर्वोत्तम जोडण्या";
  const accent = isNetwork ? "#8b1a1a" : "#b45309";

  return (
    <div>
      <button onClick={onBack} className="text-sm text-amber-800 mb-3 flex items-center gap-1">
        <ArrowLeft size={14} /> मागे
      </button>

      <div
        className="rounded-lg p-4 text-amber-50 mb-4"
        style={{
          background:
            isNetwork
              ? "linear-gradient(135deg, #8b1a1a, #c44d2e)"
              : "linear-gradient(135deg, #b45309, #d97706)"
        }}
      >
        <div className="flex items-center gap-2 mb-1">
          {isNetwork ? <Network size={16} /> : <Star size={16} />}
          <span className="text-[10px] uppercase tracking-[0.2em] opacity-80">डॅशबोर्ड</span>
        </div>
        <div className="text-xl font-bold">{title}</div>
        <div className="text-xs opacity-90 mt-0.5">{subtitle}</div>
        <div className="text-[11px] mt-2 bg-black/20 inline-block px-2 py-1 rounded">
          एकूण {pairs.length} संभाव्य जोडण्या
        </div>
      </div>

      {pairs.length === 0 ? (
        <div className="bg-white/70 rounded-lg p-8 text-center border border-amber-700/20">
          <Heart size={36} className="mx-auto text-amber-700/40 mb-2" />
          <p className="text-amber-900 font-semibold">
            {isNetwork ? "नात्यातील स्थळे आढळली नाहीत" : "जोडण्या उपलब्ध नाहीत"}
          </p>
          <p className="text-xs text-amber-900/70 mt-1">
            अधिक स्थळे नातेवाईकांच्या तपशीलांसह नोंदवा
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pairs.slice(0, 30).map((p, i) => (
            <PairCard
              key={p.b.id + "_" + p.g.id}
              pair={p}
              rank={i + 1}
              accent={accent}
              showRank={!isNetwork}
              onClick={() => onPickPair(p.b, p.g)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PairCard({ pair, rank, accent, showRank, onClick }) {
  const { b, g, commons, score, verified } = pair;
  return (
    <button
      onClick={onClick}
      className="w-full text-left bg-white/85 rounded-lg border-2 border-amber-700/20 hover:shadow-md hover:border-amber-700/40 transition-all overflow-hidden"
    >
      <div className="p-3">
        <div className="flex items-center gap-2">
          {showRank && (
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
              style={{ background: accent }}
            >
              {rank}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold">
              <span className="text-blue-900 truncate">{b.name}</span>
              <Heart size={12} className="text-red-700 fill-red-700 flex-shrink-0" />
              <span className="text-red-900 truncate">{g.name}</span>
            </div>
            <div className="text-[10px] text-amber-900/70 mt-0.5 truncate">
              {b.jaat}{b.upjaat ? " · " + b.upjaat : ""}
              {b.mulGaav ? " · " + b.mulGaav.split(",")[0] : ""}
              {" ↔ "}
              {g.mulGaav ? g.mulGaav.split(",")[0] : "—"}
            </div>
          </div>
          <div className="text-right flex-shrink-0">
            <div className="text-2xl font-bold leading-none" style={{ color: accent }}>{score}</div>
            <div className="text-[8px] uppercase tracking-wider text-amber-900/60 mt-0.5">गुण</div>
          </div>
        </div>

        {commons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 items-center">
            <span className="text-[10px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
              <Users size={9} /> {commons.length} सामायिक
            </span>
            {verified > 0 && (
              <span className="text-[10px] bg-green-700 text-white px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                <Check size={9} /> {verified} पिन पडताळले
              </span>
            )}
            <span className="text-[10px] text-amber-700 ml-auto inline-flex items-center gap-1">
              नाते पहा <ChevronRight size={11} />
            </span>
          </div>
        )}
      </div>
    </button>
  );
}

function RelationTreeView({ a, b, onBack, onHome }) {
  const commons = findCommonRelatives(a, b);
  const [detail, setDetail] = useState(null);
  return (
    <div>
      <button onClick={onBack} className="text-sm text-amber-800 mb-3 flex items-center gap-1">
        <ArrowLeft size={14} /> मागे
      </button>

      <div className="bg-white/85 rounded-lg p-4 border-2 border-amber-700/30 mb-4">
        <div className="text-[10px] uppercase tracking-wider text-amber-800 font-bold text-center mb-3">
          नातेसंबंध रचना — Relation Tree
        </div>

        {commons.length === 0 ? (
          <div className="text-center py-6">
            <Network size={36} className="mx-auto text-amber-700/40 mb-2" />
            <p className="text-sm text-amber-900">या दोन कुटुंबात आत्ता थेट सामायिक नातेवाईक आढळला नाही</p>
            <p className="text-[11px] text-amber-900/70 mt-1">तरीही जात/उपजात/गाव यांच्या आधारे ओळख जोडता येऊ शकते</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 items-start text-center">
              <div>
                <PersonNode name={a.name} role={a.gender} color="#1e4d6b" photo={a.photo} />
                <button
                  onClick={() => setDetail(a)}
                  className="mt-1.5 w-full text-[10px] font-bold uppercase tracking-wider py-1 rounded text-white hover:opacity-90 transition"
                  style={{ background: "linear-gradient(135deg, #1e4d6b, #2c6e8f)" }}
                >
                  प्रोफाइल पहा
                </button>
              </div>
              <div className="flex flex-col items-center pt-4">
                <div className="w-full h-px bg-gradient-to-r from-blue-700 via-amber-700 to-red-700"></div>
                <Heart size={18} className="text-red-700 fill-red-700 my-1" />
              </div>
              <div>
                <PersonNode name={b.name} role={b.gender} color="#8b1a1a" photo={b.photo} />
                <button
                  onClick={() => setDetail(b)}
                  className="mt-1.5 w-full text-[10px] font-bold uppercase tracking-wider py-1 rounded text-white hover:opacity-90 transition"
                  style={{ background: "linear-gradient(135deg, #8b1a1a, #b8311e)" }}
                >
                  प्रोफाइल पहा
                </button>
              </div>
            </div>

            <div className="text-center text-[10px] uppercase tracking-wider text-amber-800 mt-4 mb-2">
              जोडणारे सामायिक नातेवाईक
            </div>

            {commons.map((c, i) => (
              <div key={i} className="grid grid-cols-3 gap-2 items-center">
                <div className="text-right text-[11px] text-amber-900">
                  <div className="bg-blue-50 inline-block px-2 py-1 rounded border border-blue-700/30">
                    <div className="font-semibold text-blue-900">{a.name}</div>
                    <div className="text-blue-800/70">↓ {c.roleA}</div>
                  </div>
                </div>
                <div className="flex flex-col items-center">
                  <div className="bg-gradient-to-br from-amber-100 to-orange-100 border-2 border-amber-700 rounded-lg px-3 py-2 shadow-sm">
                    <Star size={14} className="mx-auto text-amber-700 mb-1" />
                    <div className="font-bold text-amber-950 text-sm">{c.name}</div>
                    <div className="text-[9px] uppercase tracking-wider text-amber-700">सामायिक</div>
                  </div>
                </div>
                <div className="text-left text-[11px] text-amber-900">
                  <div className="bg-red-50 inline-block px-2 py-1 rounded border border-red-700/30">
                    <div className="font-semibold text-red-900">{b.name}</div>
                    <div className="text-red-800/70">↓ {c.roleB}</div>
                  </div>
                </div>
              </div>
            ))}

            <div className="bg-amber-100/60 rounded p-3 mt-4 border border-amber-700/30">
              <p className="text-xs text-amber-950 leading-relaxed">
                <strong>सारांश:</strong> {a.name} आणि {b.name} यांच्या कुटुंबांमध्ये <strong className="text-red-900">{commons.length}</strong> सामायिक व्यक्ती आहेत. यांच्यामार्फत दोन्ही कुटुंबांची आधीच ओळख असण्याची शक्यता आहे — चौकशीसाठी हाच योग्य मार्ग.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white/85 rounded-lg border-2 border-amber-700/30 mb-4 overflow-hidden">
        <div className="bg-gradient-to-r from-amber-800 to-red-900 px-3 py-2 flex items-center gap-2">
          <Sparkles size={14} className="text-amber-100" />
          <div className="text-amber-50 text-xs font-bold tracking-wider">AI नातेसंबंध तज्ञ — विश्लेषण</div>
        </div>
        <AIInsight a={a} b={b} commons={commons} score={calculateMatchScore(a, b, commons)} mode="relation" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FamilyDetail p={a} color="#1e4d6b" />
        <FamilyDetail p={b} color="#8b1a1a" />
      </div>

      {detail && <ProfileDetailModal person={detail} onClose={() => setDetail(null)} onHome={onHome} />}
    </div>
  );
}

function ProfileDetailModal({ person: p, onClose, onHome }) {
  const isBoy = p.gender === "मुलगा";
  const themeColor = isBoy ? "#1e4d6b" : "#8b1a1a";
  const themeColorLight = isBoy ? "#2c6e8f" : "#b8311e";
  const expectationTitle = isBoy
    ? "मुलाची मुलीकडून अपेक्षा"
    : "मुलीची मुलाकडून अपेक्षा";

  const expRows = [
    { icon: "💍", label: "वैवाहिक स्थिती", value: p.expMaritalStatus },
    { icon: "🎂", label: "वयोमर्यादा", value: (p.expMinAge || p.expMaxAge) ? ((p.expMinAge || "—") + " ते " + (p.expMaxAge || "—") + " वर्षे") : "" },
    { icon: "📏", label: "उंची", value: (p.expMinHeight || p.expMaxHeight) ? ((p.expMinHeight || "—") + " ते " + (p.expMaxHeight || "—")) : "" },
    { icon: "🌸", label: "रंगरूप", value: p.expComplexion },
    { icon: "🎓", label: "किमान शिक्षण", value: p.expMinEducation },
    { icon: "💼", label: "व्यवसाय", value: p.expOccupation },
    { icon: "🏛️", label: "जात अपेक्षा", value: p.expCastePref },
    { icon: "💰", label: "आर्थिक", value: p.expFinancial }
  ].filter((r) => r.value);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: "rgba(20,10,5,0.78)", backdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl"
        style={{ background: "linear-gradient(180deg, #fef3e0 0%, #fdf6ec 100%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top action buttons: Home + Close */}
        <div className="absolute top-3 right-3 z-10 flex gap-2">
          {onHome && (
            <button
              onClick={() => { onClose(); onHome(); }}
              className="px-3 h-9 rounded-full bg-black/40 backdrop-blur text-white flex items-center gap-1.5 text-xs font-bold hover:bg-black/60 transition"
            >
              🏠 होम
            </button>
          )}
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-black/40 backdrop-blur text-white flex items-center justify-center hover:bg-black/60 transition"
          >
            ✕
          </button>
        </div>

        {/* Full size photo hero */}
        <div className="relative w-full aspect-square overflow-hidden" style={{ background: themeColor }}>
          {p.photo ? (
            <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white text-9xl font-bold">
              {isBoy ? "♂" : "♀"}
            </div>
          )}
          <div
            className="absolute bottom-0 left-0 right-0 p-5 pt-16 text-white"
            style={{ background: "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.75) 100%)" }}
          >
            <div className="text-2xl font-bold drop-shadow-lg">{p.name}</div>
            <div className="text-xs opacity-90 mt-1 drop-shadow flex flex-wrap gap-x-2 gap-y-0.5">
              {p.age && <span>🎂 {p.age} वर्षे</span>}
              {p.height && <span>📏 {p.height}</span>}
              {p.jaat && <span>🏛️ {p.jaat}</span>}
            </div>
          </div>
        </div>

        {/* Quick info card */}
        <div className="px-5 pt-4 pb-2">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {p.education && (
              <div className="bg-white/70 rounded-lg p-2 border border-amber-700/20">
                <div className="text-amber-800/70 text-[9px] uppercase tracking-wider font-bold">शिक्षण</div>
                <div className="text-amber-950 font-semibold mt-0.5 truncate">{p.education}</div>
              </div>
            )}
            {p.occupation && (
              <div className="bg-white/70 rounded-lg p-2 border border-amber-700/20">
                <div className="text-amber-800/70 text-[9px] uppercase tracking-wider font-bold">व्यवसाय</div>
                <div className="text-amber-950 font-semibold mt-0.5 truncate">{p.occupation}</div>
              </div>
            )}
            {p.mulGaav && (
              <div className="bg-white/70 rounded-lg p-2 border border-amber-700/20 col-span-2">
                <div className="text-amber-800/70 text-[9px] uppercase tracking-wider font-bold">मूळ गाव</div>
                <div className="text-amber-950 font-semibold mt-0.5 truncate">{p.mulGaav}</div>
              </div>
            )}
          </div>
        </div>

        {/* Expectations section */}
        <div className="px-5 pb-6 pt-3">
          <div
            className="rounded-2xl p-4 border-2 relative overflow-hidden"
            style={{
              background: "linear-gradient(135deg, " + themeColor + "08, " + themeColor + "03)",
              borderColor: themeColor + "30"
            }}
          >
            <div className="flex items-center gap-2 mb-3">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm shadow"
                style={{ background: "linear-gradient(135deg, " + themeColor + ", " + themeColorLight + ")" }}
              >
                ❤
              </div>
              <div>
                <div className="text-[9px] uppercase tracking-[0.2em] font-bold" style={{ color: themeColor }}>
                  अपेक्षित जोडीदार
                </div>
                <div className="text-sm font-bold text-amber-950">{expectationTitle}</div>
              </div>
            </div>

            {expRows.length === 0 ? (
              <div className="text-center py-4 text-xs text-amber-900/60 italic">
                अपेक्षा अद्याप नोंदवल्या नाहीत
              </div>
            ) : (
              <div className="space-y-1.5">
                {expRows.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 bg-white/60 rounded-lg px-2.5 py-1.5">
                    <div className="text-base flex-shrink-0">{r.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[9px] uppercase tracking-wider text-amber-800/70 font-bold">{r.label}</div>
                      <div className="text-[12px] text-amber-950 font-semibold leading-snug">{r.value}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {p.expNotes && (
              <div className="mt-3 bg-amber-100/60 border border-amber-700/30 rounded-lg p-2.5">
                <div className="text-[9px] uppercase tracking-wider text-red-900 font-bold mb-1">विशेष अपेक्षा</div>
                <div className="text-[12px] text-amber-950 leading-relaxed">{p.expNotes}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PersonNode({ name, role, color, photo }) {
  return (
    <div className="rounded-lg p-2 border-2 shadow-md" style={{ background: color + "15", borderColor: color + "60" }}>
      <div className="w-8 h-8 rounded-full mx-auto flex items-center justify-center text-white text-sm mb-1 overflow-hidden" style={{ background: color }}>
        {photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : (role === "मुलगा" ? "♂" : "♀")}
      </div>
      <div className="text-xs font-bold truncate" style={{ color }}>{name}</div>
    </div>
  );
}

function FamilyDetail({ p, color }) {
  return (
    <div className="bg-white/80 rounded-lg p-3 border-2" style={{ borderColor: color + "30" }}>
      <div className="font-bold text-sm mb-2" style={{ color }}>{p.name}</div>
      <div className="space-y-1.5 text-[11px] text-amber-900">
        <DetailLine label="आजोबा" value={p.ajobaName} />
        <DetailLine label="वडील" value={p.fatherName} />
        <DetailLine label="आत्या" value={p.fatherSisters} />
        <DetailLine label="काका" value={p.fatherBrothers} />
        <DetailLine label="आई (माहेर)" value={p.motherName} />
        <DetailLine label="मामा" value={p.motherBrothers} />
      </div>
    </div>
  );
}

function DetailLine({ label, value }) {
  if (!value) return null;
  // Handle array format (RelativeBlock data: [{name, gaon, pincode}, ...])
  const display = Array.isArray(value)
    ? value
        .filter((x) => x && x.name)
        .map((x) => x.name + (x.gaon ? " (" + x.gaon + ")" : ""))
        .join(", ")
    : value;
  if (!display) return null;
  return (
    <div>
      <span className="text-amber-800/70 text-[10px] uppercase tracking-wider">{label}:</span>{" "}
      <span className="text-amber-950">{display}</span>
    </div>
  );
}

function ConfirmDialog({ msg, onYes, onNo }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-5 max-w-sm w-full border-2 border-amber-700/40 shadow-2xl">
        <p className="text-amber-950 mb-4">{msg}</p>
        <div className="flex gap-2">
          <button onClick={onNo} className="flex-1 py-2 border border-amber-700/30 rounded text-amber-900 text-sm font-semibold hover:bg-amber-50">
            नाही
          </button>
          <button onClick={onYes} className="flex-1 py-2 bg-red-900 text-amber-50 rounded text-sm font-semibold hover:bg-red-800">
            होय
          </button>
        </div>
      </div>
    </div>
  );
}

function FontImport() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Tiro+Devanagari+Marathi&family=Cormorant+Garamond:wght@400;600&family=Noto+Serif+Devanagari:wght@400;600;700&display=swap');
      input, select, textarea, button { font-family: inherit; }
    `}</style>
  );
}

function DecorativeBorder() {
  return (
    <>
      {/* Top elegant gradient band */}
      <div
        className="fixed top-0 left-0 right-0 h-1.5 z-10"
        style={{
          background:
            "linear-gradient(90deg, #6b0f1a 0%, #c9a227 25%, #8b1a1a 50%, #c9a227 75%, #6b0f1a 100%)"
        }}
      ></div>
      {/* Top decorative pattern */}
      <div
        className="fixed top-1.5 left-0 right-0 h-3 z-10 opacity-60"
        style={{
          background: "repeating-linear-gradient(45deg, transparent 0, transparent 8px, #c9a22720 8px, #c9a22720 10px)"
        }}
      ></div>
      {/* Bottom mirror */}
      <div
        className="fixed bottom-1.5 left-0 right-0 h-3 z-10 opacity-60"
        style={{
          background: "repeating-linear-gradient(-45deg, transparent 0, transparent 8px, #c9a22720 8px, #c9a22720 10px)"
        }}
      ></div>
      <div
        className="fixed bottom-0 left-0 right-0 h-1.5 z-10"
        style={{
          background:
            "linear-gradient(90deg, #6b0f1a 0%, #c9a227 25%, #8b1a1a 50%, #c9a227 75%, #6b0f1a 100%)"
        }}
      ></div>
      {/* Ambient orbs */}
      <div
        className="fixed top-20 -left-32 w-96 h-96 rounded-full opacity-30 pointer-events-none blur-3xl"
        style={{ background: "radial-gradient(circle, #c9a22755 0%, transparent 60%)" }}
      ></div>
      <div
        className="fixed bottom-20 -right-32 w-96 h-96 rounded-full opacity-30 pointer-events-none blur-3xl"
        style={{ background: "radial-gradient(circle, #8b1a1a55 0%, transparent 60%)" }}
      ></div>
      {/* Fine paisley dot pattern */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.025]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 25% 25%, #8b1a1a 1.5px, transparent 1.5px), radial-gradient(circle at 75% 75%, #c9a227 1.5px, transparent 1.5px)",
          backgroundSize: "40px 40px"
        }}
      ></div>
    </>
  );
}
