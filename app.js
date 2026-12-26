let features = [];

const svg = d3.select("#map");

const zoom = d3.zoom()
    .scaleExtent([1, 12])
    .on("zoom", event => {
        svg.select(".map-layer").attr("transform", event.transform);
    });

svg.call(zoom);

function drawMap(featuresToDraw) {
    const width = svg.node().clientWidth;
    const height = svg.node().clientHeight;

    const projection = d3.geoNaturalEarth1().fitSize(
        [width, height],
        { type: 'FeatureCollection', features: featuresToDraw }
    );
    const path = d3.geoPath(projection);

    svg.selectAll(".map-layer").remove();
    svg.call(zoom.transform, d3.zoomIdentity);

    svg.append("g")
        .attr("class", "map-layer")
        .selectAll("path")
        .data(featuresToDraw)
        .join("path")
        .attr("d", path)
        .attr("data-name", d => d.properties.NAME)
        .attr("class", "country");
}

function reverseRings(feature) {
    const g = feature.geometry;
    let polygons = g.coordinates;

    if(g.type === "Polygon") {
        polygons = [g.coordinates];
    }

    polygons.forEach(polygon => polygon.forEach(ring => ring.reverse()));
}

// Some longitudes are a hair past 180 (e.g. 180.00000000000006), which D3 wraps to
// the other side of the world and stretches the map frame.
function clampLongitudes(feature) {
    const g = feature.geometry;
    let polygons = g.coordinates;

    if(g.type === "Polygon") {
        polygons = [g.coordinates];
    }

    polygons.forEach(polygon => polygon.forEach(ring => ring.forEach(point => {
        point[0] = Math.max(-180, Math.min(180, point[0]));
    })));
}

// [west, south, east, north]. Pieces of a country whose centre falls outside
// its continent's box (Russia's tip past the date line, French Guiana, one Fiji island)
// are dropped so they don't shrink the map.
const continentBoxes = {
    "Europe": [-30, 30, 180, 85],
    "Oceania": [100, -50, 180, 5]
};

function trimStrayPieces(feature) {
    const box = continentBoxes[feature.properties.CONTINENT];
    const g = feature.geometry;

    if(!box || g.type !== "MultiPolygon") {
        return;
    }

    g.coordinates = g.coordinates.filter(polygon => {
        const centre = d3.geoCentroid({ type: "Polygon", coordinates: polygon });
        return centre[0] >= box[0] && centre[0] <= box[2] &&
               centre[1] >= box[1] && centre[1] <= box[3];
    });
}

let selected  = [];

const countryInput = document.querySelector("#country-input");
const addBtn = document.querySelector("#add-btn");
const errorMsg = document.querySelector("#error-msg");
const countryList = document.querySelector("#country-list");
const datalist = document.querySelector("#country-options");
const retryBtn = document.querySelector("#retry-btn");
let total = 0;

const aliases = {
    // United States
    "usa": "United States of America",
    "us": "United States of America",
    "united states": "United States of America",
    "u.s.": "United States of America",
    "u.s.a.": "United States of America",
    "america": "United States of America",

    // United Kingdom
    "uk": "United Kingdom",
    "u.k.": "United Kingdom",
    "england": "United Kingdom",
    "great britain": "United Kingdom",
    "britain": "United Kingdom",

    // Europe
    "czech republic": "Czechia",
    "holland": "Netherlands",
    "the netherlands": "Netherlands",
    "republic of ireland": "Ireland",
    "macedonia": "North Macedonia",
    "bosnia": "Bosnia and Herz.",
    "bosnia and herzegovina": "Bosnia and Herz.",
    "bosnia & herzegovina": "Bosnia and Herz.",
    "russian federation": "Russia",
    "turkiye": "Turkey",
    "türkiye": "Turkey",
    "northern cyprus": "N. Cyprus",

    // Africa
    "ivory coast": "Côte d'Ivoire",
    "cote d'ivoire": "Côte d'Ivoire",
    "drc": "Dem. Rep. Congo",
    "dr congo": "Dem. Rep. Congo",
    "democratic republic of the congo": "Dem. Rep. Congo",
    "democratic republic of congo": "Dem. Rep. Congo",
    "congo-kinshasa": "Dem. Rep. Congo",
    "congo kinshasa": "Dem. Rep. Congo",
    "republic of the congo": "Congo",
    "republic of congo": "Congo",
    "congo-brazzaville": "Congo",
    "congo brazzaville": "Congo",
    "south sudan": "S. Sudan",
    "central african republic": "Central African Rep.",
    "car": "Central African Rep.",
    "equatorial guinea": "Eq. Guinea",
    "western sahara": "W. Sahara",
    "swaziland": "eSwatini",
    "eswatini": "eSwatini",
    "the gambia": "Gambia",

    // Asia
    "burma": "Myanmar",
    "east timor": "Timor-Leste",
    "timor leste": "Timor-Leste",
    "dprk": "North Korea",
    "republic of korea": "South Korea",
    "viet nam": "Vietnam",
    "lao": "Laos",
    "uae": "United Arab Emirates",
    "emirates": "United Arab Emirates",
    "palestinian territories": "Palestine",
    "state of palestine": "Palestine",
    "west bank": "Palestine",

    // Americas and Oceania
    "dominican republic": "Dominican Rep.",
    "falkland islands": "Falkland Is.",
    "falklands": "Falkland Is.",
    "the bahamas": "Bahamas",
    "trinidad": "Trinidad and Tobago",
    "solomon islands": "Solomon Is.",
    "png": "Papua New Guinea",

    // Other
    "french southern and antarctic lands": "Fr. S. Antarctic Lands"
};

function findCountryName(txt) {
    const types = txt.trim().toLowerCase();

    if(aliases[types]) {
        return aliases[types];
    }

    const match = features.find(f => f.properties.NAME.toLowerCase() === types);
    if(match) {
        return match.properties.NAME;
    }
    return null;
}

function renderList() {
    countryList.innerHTML = "";

    selected.forEach(name => {
        const li = document.createElement("li");
        li.textContent = name + " ";

        const removeBtn = document.createElement("button");
        removeBtn.textContent = "x";
        removeBtn.setAttribute("aria-label", "Remove " + name);
        removeBtn.addEventListener("click", () => {
            selected = selected.filter(n => n !== name);
            renderList();
        });

        li.appendChild(removeBtn);
        countryList.appendChild(li);
    });

    saveSelected();
}

function saveSelected() {
    try {
        localStorage.setItem("geohug-selected", JSON.stringify(selected));
    } catch(e) {}
}

function loadSelected() {
    try {
        const saved = JSON.parse(localStorage.getItem("geohug-selected"));
        if(Array.isArray(saved)) {
            selected = saved.filter(name => features.some(f => f.properties.NAME === name));
            renderList();
        }
    } catch(e) {}
}

function addCountry() {
    const name = findCountryName(countryInput.value);

    if(name === null) {
        errorMsg.textContent = "Country not found. Check the spelling";
        return;
    }

    if(selected.includes(name)) {
        errorMsg.textContent = name + " is already in the list.";
        return;
    }

    selected.push(name);
    errorMsg.textContent = "";
    countryInput.value = "";
    renderList();
}

function fillDataList() {
    const names = features
    .map(f => f.properties.NAME).sort();

    names.forEach(name => {
        const option = document.createElement("option");
        option.value = name;
        datalist.appendChild(option);
    });
}

const presetSelect = document.querySelector("#preset-select");
const presetAddBtn = document.querySelector("#preset-add-btn");
const presetReplaceBtn = document.querySelector("#preset-replace-btn");
const clearBtn = document.querySelector("#clear-btn");

let presetGroups = {};

const customAreas = {
    "Nordic countries" : ["Norway", "Sweden", "Denmark", "Finland", "Iceland"],
    "Baltic states" : ["Estonia", "Latvia", "Lithuania"],
    "Balkans" : ["Albania", "Bosnia and Herz.", "Bulgaria", "Croatia", "Greece", "Kosovo", "Montenegro", "North Macedonia", "Romania", "Serbia", "Slovenia"],
    "British Isles" : ["United Kingdom", "Ireland"],
    "Benelux" : ["Belgium", "Netherlands", "Luxembourg"],
    "Caucasus" : ["Armenia", "Azerbaijan", "Georgia"],
    "Middle East" : ["Turkey", "Syria", "Lebanon", "Israel", "Palestine", "Jordan", "Iraq", "Iran", "Kuwait", "Saudi Arabia", "Qatar", "United Arab Emirates", "Oman", "Yemen", "Egypt"],
    "Mainland Southeast Asia" : ["Myanmar", "Thailand", "Laos", "Cambodia", "Vietnam"],
    "Horn of Africa" : ["Ethiopia", "Eritrea", "Djibouti", "Somalia"],
    "Sahel" : ["Senegal", "Mauritania", "Mali", "Burkina Faso", "Niger", "Chad"],
    "Maghreb" : ["Morocco", "Algeria", "Tunisia", "Libya"],
    "Andean countries" : ["Colombia", "Venezuela", "Ecuador", "Peru", "Bolivia", "Chile"],
    "The -stans" : ["Kazakhstan", "Uzbekistan", "Tajikistan", "Kyrgyzstan", "Turkmenistan", "Afghanistan", "Pakistan"],
};

function buildPresetGroups() {
    const continents = {};
    const regions = {};

    features.forEach(f => {
        const name = f.properties.NAME;
        const continent = f.properties.CONTINENT;
        const subregion = f.properties.SUBREGION;

        if(!continents[continent]) {
            continents[continent] = [];
        }
        continents[continent].push(name);

        if(subregion !== continent) {
            if(!regions[subregion]) {
                regions[subregion] = [];
            }
            regions[subregion].push(name);
        }
    });

    presetGroups = {
        "Continents" : continents,
        "Regions": regions,
        "Areas": customAreas
    };
}

function fillPresetSelect() {
    presetSelect.innerHTML = "";

    Object.keys(presetGroups).forEach(groupName => {
        const optgroup = document.createElement("optgroup");
        optgroup.label = groupName;

        Object.keys(presetGroups[groupName]).sort().forEach(presetName => {
            const names = presetGroups[groupName][presetName];
            if(names.length < 2) {
                return;
            }

            const option = document.createElement("option");
            option.value = groupName + "|" + presetName;
            option.textContent = presetName + " (" + names.length + ") ";
            optgroup.appendChild(option);
        });

        presetSelect.appendChild(optgroup);
    });
}

function getPresetLabel() {
    return presetSelect.options[presetSelect.selectedIndex].textContent.trim();
}

function getPresetNames() {
    const parts = presetSelect.value.split("|");
    const names = presetGroups[parts[0]][parts[1]];

    return names.filter(name => features.some(f => f.properties.NAME === name));
}

function addPreset() {
    getPresetNames().forEach(name => {
        if(!selected.includes(name)) {
            selected.push(name);
        }
    });

    renderList();
    errorMsg.textContent = "Added " + getPresetLabel() + ". The list now has " + selected.length + " countries.";
}

function replacePreset() {
    selected = [];
    addPreset();
    errorMsg.textContent = "Replaced the list with " + getPresetLabel() + ".";
}

function clearList() {
    selected = [];
    errorMsg.textContent = "";
    renderList();
}

presetAddBtn.addEventListener("click", addPreset);
presetReplaceBtn.addEventListener("click", replacePreset);
clearBtn.addEventListener("click", clearList);

addBtn.addEventListener("click", addCountry);
countryInput.addEventListener("keydown", event => {
    if(event.key === "Enter") {
        addCountry();
    }
});

const setupScreen = document.querySelector("#setup-screen");
const quizScreen = document.querySelector("#quiz-screen");
const resultScreen = document.querySelector("#result-screen");
const startBtn = document.querySelector("#start-btn");
const promptEl = document.querySelector("#prompt");
const scoreEl = document.querySelector("#score");
const finalScoreEl = document.querySelector("#final-score");
const restartBtn = document.querySelector("#restart-btn");
const exitBtn = document.querySelector("#exit-btn");
const timerEl = document.querySelector("#timer");
const recallBox = document.querySelector("#recall-box");
const recallInput = document.querySelector("#recall-input");
const recallBtn = document.querySelector("#recall-btn");
const giveUpBtn = document.querySelector("#giveup-btn");
const skipBtn = document.querySelector("#skip-btn");
const recallMsg = document.querySelector("#recall-msg");

let queue = [];
let currentTarget = null;
let score = 0;
let missed = [];
let acceptingClicks = false;
let currentVisible = [];
let correctNames = [];
let feedbackTimer = null;
let timerId = null;
let startTime = 0;
let mode = "click";

function getVisibleFeatures() {
    const continents = new Set();

    selected.forEach(name => {
        const match = features.find(f => f.properties.NAME === name);
        continents.add(match.properties.CONTINENT);
    });

    return features.filter(f => continents.has(f.properties.CONTINENT));
}

function shuffleArray(array) {
    const copy = [...array];

    for(let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
}

function showNextQuestion() {
    if(queue.length === 0) {
        showResults();
        return;
    }

    currentTarget = queue.pop();
    promptEl.textContent = "Click: " + currentTarget;
    scoreEl.textContent = "Score: " + score;
    acceptingClicks = true;
}

function handleClick(event, d) {
    if(!acceptingClicks) {
        return;
    }
    acceptingClicks = false;

    if(d.properties.NAME === currentTarget) {
        score++;
        correctNames.push(currentTarget);
        d3.select(event.currentTarget).classed("correct", true);
        showNextQuestion();
        return;
    }

    missed.push(currentTarget);
    d3.select(event.currentTarget).classed("wrong", true);
    svg.selectAll("path")
        .filter(f => f.properties.NAME === currentTarget)
        .classed("reveal", true);

    feedbackTimer = setTimeout(() => {
        svg.selectAll(".wrong, .reveal")
            .classed("wrong", false)
            .classed("reveal", false);
        showNextQuestion();
    }, 1200);
}

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return minutes + ":" + String(secs).padStart(2, "0");
}

function getElapsedSeconds() {
    return Math.floor((Date.now() - startTime) / 1000);
}

function stopTimer() {
    clearInterval(timerId);
    timerId = null;
}

function startTimer() {
    stopTimer();
    startTime = Date.now();
    timerEl.textContent = "Time: 0:00";

    timerId = setInterval(() => {
        timerEl.textContent = "Time: " + formatTime(getElapsedSeconds());
    }, 250);
}

function getMode() {
    return document.querySelector('input[name="mode"]:checked').value;
}

function beginQuestions(names) {
    recallBox.classList.add("hidden");
    queue = shuffleArray(names);
    total = names.length;
    score = 0;
    missed = [];
    correctNames = [];

    startTimer();

    svg.selectAll("path")
        .classed("correct", false)
        .on("click", handleClick);
    showNextQuestion();
}

function beginRecall(names) {
    queue = [...names];
    total = names.length;
    score = 0;
    missed = [];
    correctNames = [];
    acceptingClicks = false;

    startTimer();
    svg.selectAll("path")
        .classed("correct", false)
        .classed("target", d => names.includes(d.properties.NAME))
        .on("click", null);

    recallBox.classList.remove("hidden");
    skipBtn.classList.add("hidden");
    recallInput.value = "";
    recallMsg.textContent = "";
    promptEl.textContent = "Recall the dark grey countries, then press Enter.";
    scoreEl.textContent = "Found: 0 / " + total;
    recallInput.focus();
}

function submitRecall() {
    if(recallInput.value.trim() === "") {
        return;
    }

    const name = findCountryName(recallInput.value);
    recallInput.value = "";

    if(name===null) {
        recallMsg.textContent = "Not recognised. Check the spelling.";
        return;
    }

    if(correctNames.includes(name)) {
        recallMsg.textContent = name + " is already found.";
        return;
    }

    if(!queue.includes(name)) {
        recallMsg.textContent = name +" isn't in your list.";
        return;
    }

    queue = queue.filter(n => n !== name);
    correctNames.push(name);
    score++;
    svg.selectAll("path")
        .filter(f => f.properties.NAME === name)
        .classed("target", false)
        .classed("correct", true);

    recallMsg.textContent = "Correct: " + name;
    scoreEl.textContent = "Found: " + score + " / " + total;

    if(queue.length === 0) {
        finishRecall();
    } 
}

function finishRecall() {
    if(mode === "identify") {
        if(currentTarget !== null) {
            missed.push(currentTarget);
        }
        missed = missed.concat(queue);
    } else {
        missed = [...queue];
    }
    showResults();
}

function showNextIdentify() {
    if(queue.length === 0) {
        currentTarget = null;
        showResults();
        return;
    }

    currentTarget = queue.pop();
    svg.selectAll("path")
        .classed("target", d => d.properties.NAME === currentTarget);
    scoreEl.textContent = "Named: " + score + " / " + total;
    recallInput.focus();
}

function beginIdentify(names) {
    queue = shuffleArray(names);
    total = names.length;
    score = 0;
    missed = [];
    correctNames = [];
    acceptingClicks = false;

    startTimer();
    svg.selectAll("path")
        .classed("correct", false)
        .classed("reveal", false)
        .classed("target", false)
        .on("click", null);
    
    recallBox.classList.remove("hidden");
    skipBtn.classList.remove("hidden");
    recallInput.value = "";
    recallMsg.textContent = "";
    promptEl.textContent = "Name the highlighted country, then press Enter.";
    showNextIdentify();
}

function submitIdentify() {
    if(recallInput.value.trim() === "") {
        return;
    }

    const name = findCountryName(recallInput.value);
    recallInput.value = "";

    if(name===null) {
        recallMsg.textContent = "Not recognised. Check the spelling.";
        return;
    }
    
    if(name !== currentTarget) {
        recallMsg.textContent = "That's not it. Try again, or press Skip.";
        return;
    }

    score++;
    correctNames.push(name);
    svg.selectAll("path")
        .filter(f => f.properties.NAME === name)
        .classed("correct", true)
        .classed("target", false);

    recallMsg.textContent = "Correct: " + name;
    showNextIdentify();
}

function skipIdentify() {
    if(currentTarget === null) {
        return;
    }

    missed.push(currentTarget);
    svg.selectAll("path")
        .filter(f => f.properties.NAME === currentTarget)
        .classed("target", false)
        .classed("reveal", true);

    recallMsg.textContent = "Skipped: it was " + currentTarget;
    showNextIdentify();
}

function submitAnswer() {
    if(mode === "identify") {
        submitIdentify();
    } else {
        submitRecall();
    }
}

function beginRound(names) {
    if(mode === "recall") {
        beginRecall(names);
    } else if(mode === "identify") {
        beginIdentify(names);
    } else {
        beginQuestions(names);
    }
}

function showResults() {
    stopTimer();
    quizScreen.classList.add("hidden");
    resultScreen.classList.remove("hidden");

    let text = "You got " + score + " out of " + total + " right.";
    if(mode === "recall") {
        text = "You recalled " + score + " out of " + total + " countries.";
    } else if(mode === "identify") {
        text = "You named " + score + " out of " + total + " countries."; 
    }

    text += " Time: " + formatTime(getElapsedSeconds()) + ".";
    if(missed.length > 0) {
        text += " Missed: " + missed.join(", ");
    }
    finalScoreEl.textContent = text;
    retryBtn.classList.toggle("hidden", missed.length === 0);
}

function exitQuiz() {
    if(!confirm("Leave the quiz? Your progress will be lost.")) {
        return;
    }

    clearTimeout(feedbackTimer);
    stopTimer();
    acceptingClicks = false;

    quizScreen.classList.add("hidden");
    setupScreen.classList.remove("hidden");
}

function restart() {
    resultScreen.classList.add("hidden");
    setupScreen.classList.remove("hidden");
}

function isTarget(name) {
    if(mode === "recall") {
        return queue.includes(name);
    }
    if(mode === "identify") {
        return name === currentTarget;
    }
    return false;
}

function redrawQuizMap() {
    drawMap(currentVisible);
    svg.selectAll("path")
        .on("click", handleClick)
        .classed("correct", d => correctNames.includes(d.properties.NAME))
        .classed("target", d => mode === "recall" && queue.includes(d.properties.NAME));
}

window.addEventListener("resize", () => {
    if(!quizScreen.classList.contains("hidden")) {
        redrawQuizMap();
    }
});

function retryMissed() {
    const names = [...missed];

    resultScreen.classList.add("hidden");
    quizScreen.classList.remove("hidden");
    beginRound(names);
}

retryBtn.addEventListener("click", retryMissed);

function startQuiz() {
    if(selected.length === 0) {
        errorMsg.textContent = "Add at least one country first.";
        return;
    }

    errorMsg.textContent = "";
    setupScreen.classList.add("hidden");
    quizScreen.classList.remove("hidden");

    currentVisible = getVisibleFeatures();
    drawMap(currentVisible);
    mode = getMode();
    beginRound(selected);
}

startBtn.addEventListener("click", startQuiz);
restartBtn.addEventListener("click", restart);
exitBtn.addEventListener("click", exitQuiz);

recallBtn.addEventListener("click", submitAnswer);
recallInput.addEventListener("keydown", event => {
    if(event.key === "Enter") {
        submitAnswer();
    }
});
giveUpBtn.addEventListener("click", finishRecall);
skipBtn.addEventListener("click", skipIdentify);

d3.json("countries.geojson").then(data => {
    data.features.forEach(clampLongitudes);
    data.features.forEach(reverseRings);
    data.features.forEach(trimStrayPieces);
    features = data.features;
    fillDataList();
    buildPresetGroups();
    fillPresetSelect();
    loadSelected();
});