const EDIT_ID = new URLSearchParams(window.location.search).get("edit");
const DRAFT_KEY = "surveyDraft";
const REQUIRED_GROUPS = ["waterSupply", "toiletType", "foodProduct"];
let formDirty = false;
let draftTimer = null;
const byId = id => document.getElementById(id);

// ---------- Automatic household number ----------
function nextHouseholdNumber() {
  let max = 0;
  getRecords().forEach(r => {
    const n = parseInt(String(r.householdNumber).trim(), 10);
    if (!isNaN(n) && n > max) max = n;
  });
  return String(max + 1);
}

// ---------- Family members ----------
function calculateAge(dobInput) {
  if (!dobInput.value) return;
  const age = ageFromDob(dobInput.value);
  const ageInput = dobInput.closest(".family-member-block").querySelector(".age-input");
  if (ageInput && age !== null && age >= 0) ageInput.value = age;
}

function fillMemberBlock(block, m) {
  block.querySelector('[name="relationship[]"]').value = m.relationship || "";
  block.querySelector('[name="fullName[]"]').value = m.fullName || "";
  const dobEl = block.querySelector('[name="dob[]"]');
  if (m.dob) { dobEl.type = "date"; dobEl.value = m.dob; }
  block.querySelector('[name="age[]"]').value = m.age || "";
  block.querySelector('[name="occupation[]"]').value = m.occupation || "";
  block.querySelector('[name="income[]"]').value = m.monthlyIncome || "";
}

function addMember(prefill) {
  const container = byId("familyMembersContainer");
  if (!container) return;
  const n = container.querySelectorAll(".family-member-block").length + 1;
  const div = document.createElement("div");
  div.className = "family-member-block";
  div.setAttribute("data-member", n);
  div.innerHTML = `
    <div class="member-header">
      <div class="member-title-wrap">
        <span class="user-icon-circle"><svg viewBox="0 0 24 24" fill="#8C644B" width="16" height="16"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg></span>
        <h3>Family Member ${n}</h3>
      </div>
      <button type="button" class="remove-member-btn" onclick="removeMember(this)">Remove</button>
    </div>
    <div class="form-grid">
      <div class="form-group"><label>Relationship</label><input type="text" name="relationship[]" placeholder="Enter your relationship" required></div>
      <div class="form-group"><label>Full Name</label><input type="text" name="fullName[]" placeholder="Enter Full Name" required></div>
      <div class="form-group"><label>Date of Birth</label><input type="text" name="dob[]" placeholder="mm/dd/yyyy" onfocus="(this.type='date')" onblur="if(!this.value)this.type='text'" onchange="calculateAge(this)" required></div>
      <div class="form-group"><label>Age</label><input type="number" name="age[]" class="age-input" placeholder="Enter Age" min="0" max="120" required></div>
      <div class="form-group"><label>Occupation</label><input type="text" name="occupation[]" placeholder="Enter Occupation"></div>
      <div class="form-group"><label>Monthly Income</label><input type="number" name="income[]" placeholder="Enter Monthly Income" min="0" step="any"></div>
    </div>`;
  container.appendChild(div);
  if (prefill) fillMemberBlock(div, prefill);
  refreshPregnantSelect();
}

function removeMember(button) {
  button.closest(".family-member-block").remove();
  document.querySelectorAll(".family-member-block").forEach((el, i) => {
    el.setAttribute("data-member", i + 1);
    el.querySelector("h3").textContent = `Family Member ${i + 1}`;
  });
  refreshPregnantSelect();
  onFormChange();
}

// ---------- Validation ----------
function validateMemberAge(block) {
  if (!block) return;
  const dobEl = block.querySelector('[name="dob[]"]');
  const ageEl = block.querySelector('[name="age[]"]');
  dobEl.setCustomValidity("");
  ageEl.setCustomValidity("");

  const ageNum = parseInt(ageEl.value, 10);
  if (ageEl.value !== "" && (isNaN(ageNum) || ageNum < 0 || ageNum > 120)) {
    ageEl.setCustomValidity("Enter an age between 0 and 120.");
  }
  if (dobEl.value) {
    const expected = ageFromDob(dobEl.value);
    if (expected === null) dobEl.setCustomValidity("Enter a valid date of birth.");
    else if (expected < 0) dobEl.setCustomValidity("Date of birth cannot be in the future.");
    else if (expected > 120) dobEl.setCustomValidity("Please check this date of birth.");
    else if (ageEl.value !== "" && ageNum !== expected) {
      ageEl.setCustomValidity(`Age does not match the date of birth. It should be ${expected}.`);
    }
  }
}

function checkDuplicateHousehold() {
  const input = byId("householdNumber");
  const msg = byId("householdDupMsg");
  const value = input.value.trim().toLowerCase();
  const dup = value ? getRecords().find(r => String(r.householdNumber).trim().toLowerCase() === value && r.surveyId !== EDIT_ID) : null;

  if (dup) {
    input.setCustomValidity("This household number is already registered (" + dup.surveyId + ").");
    msg.innerHTML = `This household number is already registered (<strong>${escapeHtml(dup.surveyId)}</strong>). <a href="survey.html?edit=${encodeURIComponent(dup.surveyId)}">Edit that record instead</a>.`;
    msg.classList.remove("hidden");
  } else {
    input.setCustomValidity("");
    msg.classList.add("hidden");
  }
}

function revalidateAll() {
  checkDuplicateHousehold();
  document.querySelectorAll(".family-member-block").forEach(validateMemberAge);
}

function validateGroups() {
  let first = null;
  REQUIRED_GROUPS.forEach(name => {
    const ok = document.querySelectorAll(`input[name="${name}"]:checked`).length > 0;
    byId("err-" + name).classList.toggle("hidden", ok);
    if (!ok && !first) first = byId("err-" + name);
  });
  if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
  return !first;
}

// ---------- Water supply "Other" ----------
function toggleWaterOther() {
  const cb = document.querySelector('input[name="waterSupply"][value="Other source"]');
  const wrap = byId("waterOtherWrap");
  const input = byId("waterOther");
  if (!cb || !wrap || !input) return;
  wrap.classList.toggle("hidden", !cb.checked);
  input.disabled = !cb.checked;
  input.required = cb.checked;
  if (!cb.checked) input.value = "";
}

// ---------- Health history / pregnancy ----------
function toggleReason(inputId, isEnabled) {
  const input = byId(inputId);
  if (!input) return;
  input.disabled = !isEnabled;
  input.required = isEnabled;
  if (!isEnabled) input.value = "";
}

function refreshPregnantSelect() {
  const sel = byId("pregnantMember");
  if (!sel) return;
  const current = sel.value;
  const names = [];
  document.querySelectorAll('[name="fullName[]"]').forEach(i => {
    const n = i.value.trim();
    if (n && !names.includes(n)) names.push(n);
  });
  sel.innerHTML = '<option value="">Select family member</option>' +
    names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(current)) sel.value = current;
}

// Pregnancy section: everything below the Yes/No question is locked
// unless the answer is Yes. Choosing No (or nothing yet) clears and locks it.
function togglePregnancyFields(isPregnant) {
  const card = document.querySelector(".pregnancy-card");
  if (!card) return;
  refreshPregnantSelect();

  card.querySelectorAll(
    '#pregnantMember, input[name="immunization"], #lmp, #edd, input[name="feedingMethod"]'
  ).forEach(el => {
    el.disabled = !isPregnant;
    if (!isPregnant) {
      if (el.type === "radio" || el.type === "checkbox") el.checked = false;
      else if (el.tagName === "SELECT") el.value = "";
      else { el.value = ""; el.type = "text"; }
    }
  });

  const sel = byId("pregnantMember");
  if (sel) sel.required = isPregnant;
  card.classList.toggle("preg-locked", !isPregnant);
}

function calculateEDD(lmpInput) {
  if (!lmpInput.value) return;
  const d = new Date(lmpInput.value);
  if (isNaN(d)) return;
  d.setDate(d.getDate() + 280);
  const eddInput = byId("edd");
  if (eddInput) {
    eddInput.type = "date";
    eddInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

// ---------- ID ----------
function generateSurveyId(records) {
  const d = new Date();
  const date = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id;
  do {
    let suffix = "";
    for (let i = 0; i < 5; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    id = `HHS-${date}-${suffix}`;
  } while (records.some(r => r.surveyId === id));
  return id;
}

// ---------- Read the whole form ----------
function collectFormData() {
  const fd = new FormData(byId("surveyForm"));
  const rel = fd.getAll("relationship[]"), names = fd.getAll("fullName[]"), dobs = fd.getAll("dob[]"),
        ages = fd.getAll("age[]"), jobs = fd.getAll("occupation[]"), incomes = fd.getAll("income[]");

  const pregnant = fd.get("pregnant") || "";
  const isPregnant = pregnant === "Yes";
  const water = fd.getAll("waterSupply");

  return {
    householdNumber: (byId("householdNumber").value || "").trim(),
    purok: (fd.get("purok") || "").trim(),
    address: (fd.get("address") || "").trim(),
    members: names.map((n, i) => ({
      relationship: rel[i].trim(), fullName: n.trim(), dob: dobs[i], age: ages[i],
      occupation: jobs[i].trim(), monthlyIncome: incomes[i]
    })),
    hospitalized: fd.get("hospitalized") || "",
    hospitalizedReason: fd.get("hospitalizedReason") || "",
    died: fd.get("died") || "",
    deathReason: fd.get("deathReason") || "",
    houseOwnership: fd.get("houseOwnership") || "",
    drainage: fd.get("drainage") || "",
    fence: fd.get("fence") || "",
    dwellingUnit: fd.get("dwellingUnit") || "",
    meralco: fd.get("meralco") || "",
    telephone: fd.get("telephone") || "",
    waterSupply: water,
    waterSupplyOther: water.includes("Other source") ? (fd.get("waterOther") || "").trim() : "",
    toiletType: fd.getAll("toiletType"),
    foodProduct: fd.getAll("foodProduct"),
    pregnant: pregnant,
    // Only kept when the answer is Yes
    pregnantMember: isPregnant ? (fd.get("pregnantMember") || "") : "",
    immunization: fd.get("immunization") || "",
    lmp: isPregnant ? (fd.get("lmp") || "") : "",
    edd: isPregnant ? (fd.get("edd") || "") : "",
    feedingMethod: fd.getAll("feedingMethod")
  };
}

// ---------- Save ----------
function finishSurvey() {
  const form = byId("surveyForm");
  revalidateAll();
  if (!form.checkValidity()) { form.reportValidity(); return; }
  if (!validateGroups()) return;

  const data = collectFormData();
  const records = getRecords();

  if (EDIT_ID) {
    const index = records.findIndex(r => r.surveyId === EDIT_ID);
    if (index !== -1) {
      records[index] = { ...records[index], ...data, surveyId: EDIT_ID, updatedAt: new Date().toISOString() };
      try { saveRecords(records); } catch (e) { alert("Your changes could not be saved on this device. Please try again."); return; }
      formDirty = false;
      window.location.href = "search.html?updated=" + encodeURIComponent(EDIT_ID);
      return;
    }
  }

  // New record: take the next free household number at the moment of saving
  data.householdNumber = nextHouseholdNumber();
  const surveyId = generateSurveyId(records);
  records.push({ surveyId, submittedAt: new Date().toISOString(), ...data });
  try {
    saveRecords(records);
    localStorage.setItem("lastSurveyId", surveyId);
  } catch (e) { alert("Your survey could not be saved on this device. Please try again."); return; }

  formDirty = false;
  localStorage.removeItem(DRAFT_KEY);
  window.location.href = "id.html";
}

// ---------- Fill the form (edit mode and draft restore) ----------
function setRadio(name, value) {
  if (!value) return;
  const r = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (r) r.checked = true;
}

function setChecks(name, values) {
  if (!Array.isArray(values)) return;
  values.forEach(v => { const b = document.querySelector(`input[name="${name}"][value="${v}"]`); if (b) b.checked = true; });
}

function setDate(id, value) {
  const el = byId(id);
  if (el && value) { el.type = "date"; el.value = value; }
}

function fillForm(source) {
  const rec = migrateRecord({ ...source });
  byId("surveyForm").reset();

  byId("householdNumber").value = rec.householdNumber || nextHouseholdNumber();
  byId("purok").value = rec.purok || "";
  byId("address").value = rec.address || "";

  document.querySelectorAll("#familyMembersContainer .family-member-block").forEach((b, i) => { if (i > 0) b.remove(); });
  const members = rec.members;
  if (members.length > 0) {
    fillMemberBlock(document.querySelector(".family-member-block"), members[0]);
    for (let i = 1; i < members.length; i++) addMember(members[i]);
  }

  setRadio("hospitalized", rec.hospitalized);
  toggleReason("hospitalizedReason", rec.hospitalized !== "No");
  byId("hospitalizedReason").value = rec.hospitalizedReason || "";
  setRadio("died", rec.died);
  toggleReason("deathReason", rec.died !== "No");
  byId("deathReason").value = rec.deathReason || "";

  ["houseOwnership", "drainage", "fence", "dwellingUnit", "meralco", "telephone"].forEach(n => setRadio(n, rec[n]));
  setChecks("waterSupply", rec.waterSupply);
  toggleWaterOther();
  byId("waterOther").value = rec.waterSupplyOther || "";
  setChecks("toiletType", rec.toiletType);
  setChecks("foodProduct", rec.foodProduct);

  setRadio("pregnant", rec.pregnant);
  togglePregnancyFields(rec.pregnant === "Yes");
  if (rec.pregnantMember) {
    const sel = byId("pregnantMember");
    if (Array.from(sel.options).some(o => o.value === rec.pregnantMember)) sel.value = rec.pregnantMember;
  }
  setRadio("immunization", rec.immunization);
  setDate("lmp", rec.lmp);
  setDate("edd", rec.edd);
  setChecks("feedingMethod", rec.feedingMethod);
  revalidateAll();
}

// ---------- Draft + unsaved changes ----------
function onFormChange() {
  formDirty = true;
  if (EDIT_ID) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 700);
}

function saveDraft() {
  try {
    const d = collectFormData();
    const hasContent = d.purok || d.address || d.members.some(m => m.fullName || m.relationship);
    if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data: d }));
  } catch (e) {}
}

function offerDraft(form) {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (e) {}
  if (!draft || !draft.data) return;

  const box = document.createElement("div");
  box.className = "edit-banner draft-banner";
  box.innerHTML = `<span>You have an unfinished form saved on <strong></strong>.</span>
    <span class="draft-actions"><button type="button" class="act-btn edit" id="restoreDraft">Restore</button><button type="button" class="act-btn delete" id="discardDraft">Discard</button></span>`;
  box.querySelector("strong").textContent = new Date(draft.savedAt).toLocaleString();
  form.parentNode.insertBefore(box, form);

  byId("restoreDraft").onclick = () => {
    fillForm({ ...draft.data, householdNumber: nextHouseholdNumber() });
    formDirty = true;
    box.remove();
  };
  byId("discardDraft").onclick = () => { localStorage.removeItem(DRAFT_KEY); box.remove(); };
}

window.addEventListener("beforeunload", e => {
  if (formDirty) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Start ----------
document.addEventListener("DOMContentLoaded", function () {
  const form = byId("surveyForm");
  if (!form) return;

  // Automatic household number for a new record
  if (!EDIT_ID) byId("householdNumber").value = nextHouseholdNumber();
  toggleWaterOther();
  togglePregnancyFields(false);

  // Purok suggestions from records already saved
  const list = byId("purokList");
  if (list) {
    distinctPuroks(getRecords()).filter(p => p !== "Not specified").forEach(p => {
      const o = document.createElement("option");
      o.value = p;
      list.appendChild(o);
    });
  }

  form.addEventListener("input", e => {
    const t = e.target;
    if (t.name === "fullName[]") refreshPregnantSelect();
    if (t.name === "age[]" || t.name === "dob[]") validateMemberAge(t.closest(".family-member-block"));
    onFormChange();
  });

  form.addEventListener("change", e => {
    const t = e.target;
    if (t.name === "dob[]") validateMemberAge(t.closest(".family-member-block"));
    if (REQUIRED_GROUPS.includes(t.name)) {
      const ok = document.querySelectorAll(`input[name="${t.name}"]:checked`).length > 0;
      byId("err-" + t.name).classList.toggle("hidden", ok);
    }
    if (t.name === "waterSupply") toggleWaterOther();
    // "None of the above" cannot be combined with other food products
    if (t.name === "foodProduct" && t.checked) {
      document.querySelectorAll('input[name="foodProduct"]').forEach(b => {
        if (b === t) return;
        if (t.value === "None of the above" || b.value === "None of the above") b.checked = false;
      });
    }
    onFormChange();
  });

  if (!EDIT_ID) { offerDraft(form); return; }

  const rec = getRecords().find(r => r.surveyId === EDIT_ID);
  if (!rec) {
    alert("That record could not be found. It may have been deleted.");
    window.location.href = "search.html";
    return;
  }

  fillForm(rec);
  formDirty = false;

  document.title = "Edit Record";
  const topTitle = document.querySelector(".topbar h1");
  const topSub = document.querySelector(".topbar p");
  if (topTitle) topTitle.textContent = "Edit Record";
  if (topSub) topSub.textContent = "Update the answers, then press Save Changes";

  const banner = document.createElement("div");
  banner.className = "edit-banner";
  banner.innerHTML = "Editing record <strong></strong>. The ID stays the same.";
  banner.querySelector("strong").textContent = EDIT_ID;
  form.parentNode.insertBefore(banner, form);

  const finishBtn = document.querySelector(".finish-btn");
  if (finishBtn) {
    finishBtn.textContent = "SAVE CHANGES";
    const cancel = document.createElement("a");
    cancel.href = "search.html";
    cancel.className = "btn-cancel";
    cancel.textContent = "CANCEL";
    finishBtn.parentNode.insertBefore(cancel, finishBtn);
  }
});