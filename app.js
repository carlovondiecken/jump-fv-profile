const STORAGE_KEY = "jumpFvProfile.v1";
const g = 9.81;

const state = {
  athletes: [],
  activeAthleteId: null,
  activeTestId: null,
  overlayTestIds: new Set(),
};

const $ = (id) => document.getElementById(id);

const fields = {
  athleteName: $("athleteName"),
  athleteTeam: $("athleteTeam"),
  athleteSport: $("athleteSport"),
  athleteSex: $("athleteSex"),
  athleteDob: $("athleteDob"),
  bodyMass: $("bodyMass"),
  bodyHeight: $("bodyHeight"),
  lowerLimbLength: $("lowerLimbLength"),
  initialHeight: $("initialHeight"),
  pushOffDistance: $("pushOffDistance"),
  testDate: $("testDate"),
  testProtocol: $("testProtocol"),
  tester: $("tester"),
  targetSfv: $("targetSfv"),
  testNotes: $("testNotes"),
};

function uid(prefix) {
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${random}`;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function toNumber(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : "--";
}

function loadStore() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    state.athletes = Array.isArray(parsed.athletes) ? parsed.athletes : [];
    state.activeAthleteId = parsed.activeAthleteId ?? state.athletes[0]?.id ?? null;
    state.activeTestId = parsed.activeTestId ?? null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function saveStore() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    athletes: state.athletes,
    activeAthleteId: state.activeAthleteId,
    activeTestId: state.activeTestId,
  }));
}

function activeAthlete() {
  return state.athletes.find((athlete) => athlete.id === state.activeAthleteId) ?? null;
}

function activeTest() {
  const athlete = activeAthlete();
  return athlete?.tests.find((test) => test.id === state.activeTestId) ?? null;
}

function createAthlete() {
  const athlete = {
    id: uid("ATH"),
    name: "New athlete",
    team: "",
    sport: "",
    sex: "",
    dob: "",
    bodyMass: "",
    bodyHeight: "",
    lowerLimbLength: "",
    initialHeight: "",
    pushOffDistance: "",
    tests: [],
  };
  state.athletes.unshift(athlete);
  state.activeAthleteId = athlete.id;
  state.activeTestId = null;
  state.overlayTestIds.clear();
  saveStore();
  render();
}

function createTest() {
  const athlete = activeAthlete();
  if (!athlete) {
    createAthlete();
    return createTest();
  }
  saveAthleteFromFields();
  const test = {
    id: uid("TST"),
    date: today(),
    protocol: "Squat jump",
    tester: "",
    targetSfv: "-15.0",
    notes: "",
    jumps: [
      { load: 0, height: "" },
      { load: 20, height: "" },
      { load: 40, height: "" },
    ],
  };
  athlete.tests.unshift(test);
  state.activeTestId = test.id;
  state.overlayTestIds = new Set([test.id]);
  saveStore();
  render();
}

function saveAthleteFromFields(renderAfter = true) {
  const athlete = activeAthlete();
  if (!athlete) return;
  athlete.name = fields.athleteName.value.trim() || "Unnamed athlete";
  athlete.team = fields.athleteTeam.value.trim();
  athlete.sport = fields.athleteSport.value.trim();
  athlete.sex = fields.athleteSex.value;
  athlete.dob = fields.athleteDob.value;
  athlete.bodyMass = fields.bodyMass.value;
  athlete.bodyHeight = fields.bodyHeight.value;
  athlete.lowerLimbLength = fields.lowerLimbLength.value;
  athlete.initialHeight = fields.initialHeight.value;
  athlete.pushOffDistance = calculatedPushOffDistance(fields.lowerLimbLength.value, fields.initialHeight.value) ?? "";
  fields.pushOffDistance.value = athlete.pushOffDistance;
  saveStore();
  if (renderAfter) render();
  else {
    $("activeAthleteName").textContent = athlete.name;
    renderAthletes();
    refreshCurrentCalculations();
  }
}

function saveTestFromFields(renderAfter = true) {
  const test = activeTest();
  if (!test) return;
  test.date = fields.testDate.value || today();
  test.protocol = fields.testProtocol.value;
  test.tester = fields.tester.value.trim();
  test.targetSfv = fields.targetSfv.value;
  test.notes = fields.testNotes.value.trim();
  test.jumps = Array.from(document.querySelectorAll("#jumpRows tr")).map((row) => ({
    load: row.querySelector(".load-input").value,
    height: row.querySelector(".height-input").value,
  }));
  saveStore();
  if (renderAfter) render();
  else refreshCurrentCalculations();
}

function refreshCurrentCalculations() {
  const athlete = activeAthlete();
  const test = activeTest();
  if (!athlete || !test) return;
  Array.from(document.querySelectorAll("#jumpRows tr")).forEach((row) => {
    const jump = {
      load: row.querySelector(".load-input").value,
      height: row.querySelector(".height-input").value,
    };
    const result = calculateJump(toNumber(fields.bodyMass.value), toNumber(fields.pushOffDistance.value), jump);
    row.querySelector(".force-cell").textContent = result ? round(result.force, 0) : "--";
    row.querySelector(".velocity-cell").textContent = result ? round(result.velocity, 2) : "--";
  });
  const profile = profileFor(test, athlete);
  updateMetrics(profile.regression, athlete);
  renderHistory();
  drawOverlayChart();
}

function calculateJump(bodyMassKg, pushOffCm, jump) {
  const loadKg = toNumber(jump.load);
  const heightCm = toNumber(jump.height);
  if (bodyMassKg === null || pushOffCm === null || loadKg === null || heightCm === null || heightCm <= 0 || pushOffCm <= 0) {
    return null;
  }
  const systemMass = bodyMassKg + loadKg;
  const h = heightCm / 100;
  const hpo = pushOffCm / 100;
  const force = systemMass * g * (1 + h / hpo);
  const velocity = Math.sqrt((g * h) / 2);
  return {
    loadKg,
    heightCm,
    force,
    velocity,
    power: force * velocity,
  };
}

function linearRegression(points) {
  if (points.length < 2) return null;
  const n = points.length;
  const sumX = points.reduce((sum, p) => sum + p.velocity, 0);
  const sumY = points.reduce((sum, p) => sum + p.force, 0);
  const sumXY = points.reduce((sum, p) => sum + p.velocity * p.force, 0);
  const sumXX = points.reduce((sum, p) => sum + p.velocity * p.velocity, 0);
  const denominator = n * sumXX - sumX * sumX;
  if (Math.abs(denominator) < 1e-9) return null;
  const slope = (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;
  const v0 = slope < 0 ? -intercept / slope : null;
  const pmax = v0 ? (intercept * v0) / 4 : null;
  const meanY = sumY / n;
  const ssTotal = points.reduce((sum, p) => sum + Math.pow(p.force - meanY, 2), 0);
  const ssResidual = points.reduce((sum, p) => sum + Math.pow(p.force - (slope * p.velocity + intercept), 2), 0);
  const r2 = ssTotal > 0 ? 1 - ssResidual / ssTotal : 1;
  return { f0: intercept, v0, pmax, slope, r2 };
}

function profileFor(test, athlete) {
  const bodyMass = toNumber(athlete.bodyMass);
  const pushOff = getPushOffDistance(athlete);
  const points = test.jumps.map((jump) => calculateJump(bodyMass, pushOff, jump)).filter(Boolean);
  const regression = linearRegression(points);
  return { points, regression };
}

function calculatedPushOffDistance(lowerLimbLength, initialHeight) {
  const lower = toNumber(lowerLimbLength);
  const initial = toNumber(initialHeight);
  if (lower === null || initial === null) return null;
  const pushOff = lower - initial;
  return pushOff > 0 ? round(pushOff, 1) : "";
}

function getPushOffDistance(athlete) {
  const calculated = calculatedPushOffDistance(athlete.lowerLimbLength, athlete.initialHeight);
  return toNumber(calculated || athlete.pushOffDistance);
}

function interpretProfile(regression, athlete, test) {
  const bodyMass = toNumber(athlete?.bodyMass);
  const targetSfv = toNumber(test?.targetSfv);
  if (!regression || !bodyMass || !targetSfv) {
    return {
      sfv: null,
      percent: null,
      fitLabel: "Needs data",
      profileLabel: "Incomplete",
      message: "Enter body mass, Sfv opt, and at least two valid jumps to interpret the profile.",
    };
  }

  const sfv = regression.slope / bodyMass;
  const percent = Math.abs(sfv / targetSfv) * 100;
  let fitLabel = "Excellent fit";
  if (regression.r2 < 0.8) fitLabel = "Poor fit";
  else if (regression.r2 < 0.9) fitLabel = "Questionable fit";
  else if (regression.r2 < 0.95) fitLabel = "Acceptable fit";

  let profileLabel = "Balanced profile";
  let message = "The athlete is close to the target force-velocity balance for this test.";
  if (percent < 90) {
    profileLabel = "Force to develop";
    message = "The profile is flatter than the target, suggesting force is less developed relative to velocity.";
  } else if (percent > 110) {
    profileLabel = "Velocity to develop";
    message = "The profile is steeper than the target, suggesting velocity is less developed relative to force.";
  }
  if (regression.r2 < 0.9) {
    message += " Review jump quality, load spacing, and any outlier trial before making training decisions.";
  }
  return { sfv, percent, fitLabel, profileLabel, message };
}

function renderAthletes() {
  const search = $("athleteSearch").value.trim().toLowerCase();
  const list = $("athleteList");
  list.innerHTML = "";
  state.athletes
    .filter((athlete) => [athlete.name, athlete.team, athlete.id].join(" ").toLowerCase().includes(search))
    .forEach((athlete) => {
      const button = document.createElement("button");
      button.className = `athlete-card ${athlete.id === state.activeAthleteId ? "active" : ""}`;
      button.innerHTML = `<strong>${escapeHtml(athlete.name)}</strong><small>${escapeHtml(athlete.team || "No team")} - ${athlete.tests.length} tests</small><small>${athlete.id}</small>`;
      button.addEventListener("click", () => {
        state.activeAthleteId = athlete.id;
        state.activeTestId = athlete.tests[0]?.id ?? null;
        state.overlayTestIds = new Set(state.activeTestId ? [state.activeTestId] : []);
        saveStore();
        render();
      });
      list.appendChild(button);
    });
}

function renderAthleteForm() {
  const athlete = activeAthlete();
  const test = activeTest();
  $("activeAthleteId").textContent = athlete ? athlete.id : "No athlete selected";
  $("activeAthleteName").textContent = athlete ? athlete.name : "Create or select an athlete";
  ["athleteName", "athleteTeam", "athleteSport", "athleteSex", "athleteDob", "bodyMass", "bodyHeight", "lowerLimbLength", "initialHeight"].forEach((id) => {
    fields[id].disabled = !athlete;
  });
  fields.pushOffDistance.disabled = true;
  ["testDate", "testProtocol", "tester", "targetSfv", "testNotes"].forEach((id) => {
    fields[id].disabled = !test;
  });
  $("newTestBtn").disabled = !athlete;
  $("saveAthleteBtn").disabled = !athlete;
  $("saveTestBtn").disabled = !test;
  $("csvInput").disabled = !test;
  $("addJumpBtn").disabled = !test;
  if (!athlete) return;
  fields.athleteName.value = athlete.name;
  fields.athleteTeam.value = athlete.team;
  fields.athleteSport.value = athlete.sport;
  fields.athleteSex.value = athlete.sex;
  fields.athleteDob.value = athlete.dob;
  fields.bodyMass.value = athlete.bodyMass;
  fields.bodyHeight.value = athlete.bodyHeight ?? athlete.standingHeight ?? "";
  fields.lowerLimbLength.value = athlete.lowerLimbLength ?? "";
  fields.initialHeight.value = athlete.initialHeight ?? "";
  fields.pushOffDistance.value = calculatedPushOffDistance(athlete.lowerLimbLength, athlete.initialHeight) ?? athlete.pushOffDistance ?? "";
}

function renderTestForm() {
  const test = activeTest();
  $("jumpRows").innerHTML = "";
  if (!test) {
    $("testMeta").textContent = "No test selected";
    fields.testDate.value = "";
    fields.testProtocol.value = "Squat jump";
    fields.tester.value = "";
    fields.targetSfv.value = "-15.0";
    fields.testNotes.value = "";
    updateMetrics(null, null);
    drawChart([]);
    renderHistory();
    return;
  }
  $("testMeta").textContent = test.id;
  fields.testDate.value = test.date;
  fields.testProtocol.value = test.protocol;
  fields.tester.value = test.tester;
  fields.targetSfv.value = test.targetSfv ?? "-15.0";
  fields.testNotes.value = test.notes;
  test.jumps.forEach((jump, index) => renderJumpRow(jump, index));
  const athlete = activeAthlete();
  const profile = profileFor(test, athlete);
  updateMetrics(profile.regression, athlete);
  renderHistory();
  drawOverlayChart();
}

function renderJumpRow(jump, index) {
  const row = $("jumpRowTemplate").content.firstElementChild.cloneNode(true);
  row.querySelector(".trial-number").textContent = index + 1;
  row.querySelector(".load-input").value = jump.load;
  row.querySelector(".height-input").value = jump.height;
  const result = calculateJump(toNumber(fields.bodyMass.value), toNumber(fields.pushOffDistance.value), jump);
  row.querySelector(".force-cell").textContent = result ? round(result.force, 0) : "--";
  row.querySelector(".velocity-cell").textContent = result ? round(result.velocity, 2) : "--";
  row.querySelector(".remove-row").addEventListener("click", () => {
    const test = activeTest();
    test.jumps.splice(index, 1);
    saveStore();
    render();
  });
  row.querySelectorAll("input").forEach((input) => input.addEventListener("input", debounce(() => saveTestFromFields(false), 200)));
  $("jumpRows").appendChild(row);
}

function updateMetrics(regression, athlete) {
  const bodyMass = toNumber(athlete?.bodyMass);
  const interpretation = interpretProfile(regression, athlete, activeTest());
  $("metricF0").textContent = round(regression?.f0, 0);
  $("metricF0Rel").textContent = bodyMass ? round(regression?.f0 / bodyMass, 1) : "--";
  $("metricV0").textContent = round(regression?.v0, 2);
  $("metricPmax").textContent = round(regression?.pmax, 0);
  $("metricPmaxRel").textContent = bodyMass ? round(regression?.pmax / bodyMass, 1) : "--";
  $("metricSlope").textContent = round(regression?.slope, 0);
  $("metricSfv").textContent = round(interpretation.sfv, 2);
  $("metricR2").textContent = round(regression?.r2, 3);
  $("metricProfilePct").textContent = interpretation.percent ? `${round(interpretation.percent, 0)}%` : "--";
  $("interpretationBox").innerHTML = `<strong>${escapeHtml(interpretation.profileLabel)}</strong><span>${escapeHtml(interpretation.fitLabel)}. ${escapeHtml(interpretation.message)}</span>`;
}

function renderHistory() {
  const athlete = activeAthlete();
  const history = $("testHistory");
  history.innerHTML = "";
  if (!athlete) return;
  athlete.tests.forEach((test) => {
    const profile = profileFor(test, athlete);
    const item = document.createElement("div");
    item.className = "history-item";
    const checked = state.overlayTestIds.has(test.id) ? "checked" : "";
    item.innerHTML = `
      <input type="checkbox" ${checked} aria-label="Overlay ${escapeHtml(test.date)}" />
      <button type="button" class="history-select">
        <strong>${escapeHtml(test.date || "Undated")}</strong>
        <span>${escapeHtml(test.protocol)} - F0 ${round(profile.regression?.f0, 0)} N - V0 ${round(profile.regression?.v0, 2)} m/s</span>
      </button>
      <button type="button" class="delete-test icon-btn" title="Delete test" aria-label="Delete test">x</button>
    `;
    item.querySelector("input").addEventListener("change", (event) => {
      if (event.target.checked) state.overlayTestIds.add(test.id);
      else state.overlayTestIds.delete(test.id);
      drawOverlayChart();
    });
    item.querySelector(".history-select").addEventListener("click", () => {
      state.activeTestId = test.id;
      state.overlayTestIds.add(test.id);
      saveStore();
      render();
    });
    item.querySelector(".delete-test").addEventListener("click", () => {
      athlete.tests = athlete.tests.filter((candidate) => candidate.id !== test.id);
      if (state.activeTestId === test.id) state.activeTestId = athlete.tests[0]?.id ?? null;
      state.overlayTestIds.delete(test.id);
      saveStore();
      render();
    });
    history.appendChild(item);
  });
}

function drawOverlayChart() {
  const athlete = activeAthlete();
  if (!athlete) return drawChart([]);
  const selected = athlete.tests
    .filter((test) => state.overlayTestIds.has(test.id))
    .map((test) => ({ test, athlete, ...profileFor(test, athlete) }));
  drawChart(selected);
}

function targetLineFor(profile, multiplier = 1) {
  const bodyMass = toNumber(profile.athlete?.bodyMass);
  const targetSfv = toNumber(profile.test?.targetSfv);
  const pmax = profile.regression?.pmax;
  if (!bodyMass || !targetSfv || !pmax) return null;
  const slope = targetSfv * multiplier * bodyMass;
  if (slope >= 0) return null;
  const f0 = Math.sqrt(-4 * slope * pmax);
  const v0 = -f0 / slope;
  return { f0, v0, slope };
}

function drawChart(profiles) {
  const canvas = $("profileChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(780, Math.round(rect.width * dpr));
  canvas.height = Math.round(canvas.width / 1.77);
  ctx.scale(dpr, dpr);
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  ctx.clearRect(0, 0, width, height);

  const pad = { left: 58, right: 22, top: 24, bottom: 48 };
  const points = profiles.flatMap((profile) => profile.points);
  const targetLines = profiles.flatMap((profile) =>
    [targetLineFor(profile, 0.9), targetLineFor(profile, 1), targetLineFor(profile, 1.1)].filter(Boolean)
  );
  const maxVelocity = Math.max(3.5, ...points.map((p) => p.velocity), ...profiles.map((p) => p.regression?.v0 ?? 0), ...targetLines.map((line) => line.v0));
  const maxForce = Math.max(2500, ...points.map((p) => p.force), ...profiles.map((p) => p.regression?.f0 ?? 0), ...targetLines.map((line) => line.f0));
  const x = (value) => pad.left + (value / maxVelocity) * (width - pad.left - pad.right);
  const y = (value) => height - pad.bottom - (value / maxForce) * (height - pad.top - pad.bottom);
  const colors = ["#007f78", "#d4762f", "#4466aa", "#8b5a9f", "#5e7d35", "#bd4b66"];

  ctx.strokeStyle = "#d9e0e7";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#687482";
  ctx.font = "12px system-ui";
  for (let i = 0; i <= 5; i++) {
    const yy = pad.top + ((height - pad.top - pad.bottom) / 5) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, yy);
    ctx.lineTo(width - pad.right, yy);
    ctx.stroke();
    const label = Math.round(maxForce - (maxForce / 5) * i);
    ctx.fillText(label, 10, yy + 4);
  }
  for (let i = 0; i <= 5; i++) {
    const xx = pad.left + ((width - pad.left - pad.right) / 5) * i;
    ctx.beginPath();
    ctx.moveTo(xx, pad.top);
    ctx.lineTo(xx, height - pad.bottom);
    ctx.stroke();
    ctx.fillText(((maxVelocity / 5) * i).toFixed(1), xx - 8, height - 18);
  }

  ctx.fillStyle = "#18202a";
  ctx.fillText("Force (N)", 10, 18);
  ctx.fillText("Velocity (m/s)", width - 112, height - 18);

  profiles.forEach((profile, index) => {
    if (!profile.regression?.pmax) return;
    const optimal = targetLineFor(profile, 1);
    const lower = targetLineFor(profile, 0.9);
    const upper = targetLineFor(profile, 1.1);
    if (!optimal || !lower || !upper) return;

    ctx.save();
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x(0), y(optimal.f0));
    ctx.lineTo(x(optimal.v0), y(0));
    ctx.stroke();

    ctx.strokeStyle = "#9aa6b2";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 6]);
    [lower, upper].forEach((line) => {
      ctx.beginPath();
      ctx.moveTo(x(0), y(line.f0));
      ctx.lineTo(x(line.v0), y(0));
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.fillStyle = "#111827";
    ctx.font = "12px system-ui";
    ctx.fillText("Target Sfv", width - 112, pad.top + 18 + index * 16);
    ctx.restore();
  });

  profiles.forEach((profile, index) => {
    const color = colors[index % colors.length];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    if (profile.regression?.v0 && profile.regression?.f0) {
      ctx.beginPath();
      ctx.moveTo(x(0), y(profile.regression.f0));
      ctx.lineTo(x(profile.regression.v0), y(0));
      ctx.stroke();
      const equation = `y = ${profile.regression.slope.toFixed(0)}x + ${profile.regression.f0.toFixed(0)}  R² = ${profile.regression.r2.toFixed(3)}`;
      ctx.fillText(equation, pad.left + 8, pad.top + 36 + index * 18);
    }
    profile.points.forEach((point) => {
      ctx.beginPath();
      ctx.arc(x(point.velocity), y(point.force), 5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.font = "12px system-ui";
    ctx.fillText(profile.test?.date ?? "", pad.left + 8, pad.top + 18 + index * 18);
  });

  if (!profiles.length) {
    ctx.fillStyle = "#687482";
    ctx.font = "16px system-ui";
    ctx.fillText("Save a test with at least two valid jump heights to draw the profile.", pad.left + 16, height / 2);
  }
}

function importCsv(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const test = activeTest();
    if (!test) return;
    const rows = String(reader.result)
      .split(/\r?\n/)
      .map((line) => line.split(",").map((cell) => cell.trim()))
      .filter((row) => row.length > 1);
    const headers = rows.shift()?.map((header) => header.toLowerCase()) ?? [];
    const loadIndex = headers.findIndex((header) => header.includes("load"));
    const heightIndex = headers.findIndex((header) => header.includes("jump") && header.includes("height"));
    if (loadIndex < 0 || heightIndex < 0) {
      alert("CSV import needs columns named like 'load' and 'jump height'.");
      return;
    }
    test.jumps = rows.map((row) => ({ load: row[loadIndex] ?? 0, height: row[heightIndex] ?? "" }));
    saveStore();
    render();
  };
  reader.readAsText(file);
}

function exportData() {
  const blob = new Blob([JSON.stringify({ athletes: state.athletes }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `jump-fv-profile-${today()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!Array.isArray(parsed.athletes)) throw new Error("Missing athletes array");
      state.athletes = parsed.athletes;
      state.activeAthleteId = state.athletes[0]?.id ?? null;
      state.activeTestId = state.athletes[0]?.tests?.[0]?.id ?? null;
      state.overlayTestIds = new Set(state.activeTestId ? [state.activeTestId] : []);
      saveStore();
      render();
    } catch (error) {
      alert(`Could not import data: ${error.message}`);
    }
  };
  reader.readAsText(file);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[char]);
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function render() {
  renderAthletes();
  renderAthleteForm();
  renderTestForm();
}

$("newAthleteBtn").addEventListener("click", createAthlete);
$("newTestBtn").addEventListener("click", createTest);
$("saveAthleteBtn").addEventListener("click", saveAthleteFromFields);
$("saveTestBtn").addEventListener("click", saveTestFromFields);
$("addJumpBtn").addEventListener("click", () => {
  const test = activeTest();
  if (!test) return;
  test.jumps.push({ load: "", height: "" });
  saveStore();
  render();
});
$("athleteSearch").addEventListener("input", renderAthletes);
$("exportBtn").addEventListener("click", exportData);
$("importInput").addEventListener("change", (event) => event.target.files[0] && importData(event.target.files[0]));
$("csvInput").addEventListener("change", (event) => event.target.files[0] && importCsv(event.target.files[0]));
["athleteName", "athleteTeam", "athleteSport", "athleteSex", "athleteDob", "bodyMass", "bodyHeight", "lowerLimbLength", "initialHeight"].forEach((id) => {
  fields[id].addEventListener("input", debounce(() => saveAthleteFromFields(false), 250));
});
["testDate", "testProtocol", "tester", "targetSfv", "testNotes"].forEach((id) => {
  fields[id].addEventListener("input", debounce(() => saveTestFromFields(false), 250));
});
window.addEventListener("resize", debounce(drawOverlayChart, 150));

loadStore();
if (!state.athletes.length) createAthlete();
else {
  const athlete = activeAthlete();
  state.activeTestId = state.activeTestId ?? athlete?.tests[0]?.id ?? null;
  state.overlayTestIds = new Set(state.activeTestId ? [state.activeTestId] : []);
  render();
}
