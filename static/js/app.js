// SentiMind App Logic

// Global states for Bulk Analysis
let selectedFile = null;
let analyzedData = [];
let filteredData = [];
let currentPage = 1;
const pageSize = 10;
let distributionChart = null;

// Preset text values for quick testing
const PRESETS = {
    positive: "SentiMind is absolutely outstanding! It makes analyzing customer reviews quick and easy. The team did a fantastic job.",
    negative: "This is terrible. The support is unresponsive, the website keeps crashing, and I want a full refund immediately.",
    mixed: "I absolutely love the user interface and features. However, the initial loading time is somewhat slow and frustrating. Hopefully, they fix this."
};

function usePresetText(presetKey) {
    const text = PRESETS[presetKey];
    if (text) {
        const textarea = document.getElementById('single-text-input');
        if (textarea) {
            textarea.value = text;
            const charCounter = document.getElementById('char-count');
            if (charCounter) charCounter.textContent = text.length;
            analyzeSingleText();
        }
    }
}

// Initialize Lucide Icons on load
document.addEventListener("DOMContentLoaded", () => {
    lucide.createIcons();
    setupSingleTextListeners();
    setupDragAndDrop();
});

// ----------------------------------------------------
// Navigation / Tabs
// ----------------------------------------------------
function switchTab(tabId) {
    // Toggle active tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.getElementById(`tab-${tabId}`).classList.add('active');

    // Toggle active tab contents
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
    });
    document.getElementById(`section-${tabId}`).classList.add('active');
}

// ----------------------------------------------------
// Single Text Analysis
// ----------------------------------------------------
function setupSingleTextListeners() {
    const textarea = document.getElementById('single-text-input');
    const charCounter = document.getElementById('char-count');

    if (textarea) {
        textarea.addEventListener('input', () => {
            const count = textarea.value.length;
            charCounter.textContent = count;
        });
    }
}

function getThresholdExplanation(sentiment, compoundScore) {
    const scoreStr = compoundScore.toFixed(4);
    if (sentiment === 'Positive') {
        return `This text is classified as <strong>Positive</strong> because its overall compound score of <strong>${scoreStr}</strong> is greater than or equal to the positive threshold of <strong>0.05</strong>.`;
    } else if (sentiment === 'Negative') {
        return `This text is classified as <strong>Negative</strong> because its overall compound score of <strong>${scoreStr}</strong> is less than or equal to the negative threshold of <strong>-0.05</strong>.`;
    } else {
        return `This text is classified as <strong>Neutral</strong> because its overall compound score of <strong>${scoreStr}</strong> falls within the neutral range between <strong>-0.05</strong> and <strong>0.05</strong>.`;
    }
}

function clearSingleInput() {
    const textarea = document.getElementById('single-text-input');
    textarea.value = '';
    document.getElementById('char-count').textContent = '0';
    
    // Reset to placeholder state
    document.getElementById('single-result-active').classList.add('hidden');
    document.getElementById('single-placeholder').classList.remove('hidden');
    
    // Reset sentence inspector
    const inspector = document.getElementById('sentence-inspector');
    if (inspector) inspector.classList.add('hidden');
    const heatmapText = document.getElementById('sentence-heatmap-text');
    if (heatmapText) heatmapText.innerHTML = '';

    // Clear explanation metrics
    const reasoning = document.getElementById('classification-reasoning');
    if (reasoning) reasoning.innerHTML = 'Analyzing metrics...';
    const posList = document.getElementById('pos-drivers-list');
    if (posList) posList.innerHTML = '';
    const negList = document.getElementById('neg-drivers-list');
    if (negList) negList.innerHTML = '';
}

async function analyzeSingleText() {
    const textInput = document.getElementById('single-text-input').value.trim();
    const btn = document.getElementById('btn-analyze-single');
    const activeResult = document.getElementById('single-result-active');
    const placeholder = document.getElementById('single-placeholder');
    
    if (!textInput) {
        alert("Please enter some text to analyze.");
        return;
    }

    // Set Loading State
    btn.disabled = true;
    btn.innerHTML = `<span>Analyzing...</span><span class="spinner"></span>`;

    try {
        const response = await fetch('/api/analyze', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ text: textInput })
        });

        const result = await response.json();
        
        if (!response.ok) {
            throw new Error(result.error || "Failed to analyze sentiment");
        }

        // Render Results
        placeholder.classList.add('hidden');
        activeResult.classList.remove('hidden');

        // 1. Sentiment Badge
        const badge = document.getElementById('sentiment-output-badge');
        const emoji = document.getElementById('badge-emoji');
        const label = document.getElementById('badge-label');
        
        badge.className = "sentiment-badge"; // Reset classes
        if (result.sentiment === 'Positive') {
            badge.classList.add('positive');
            emoji.textContent = '😊';
            label.textContent = 'Positive';
        } else if (result.sentiment === 'Negative') {
            badge.classList.add('negative');
            emoji.textContent = '😢';
            label.textContent = 'Negative';
        } else {
            badge.classList.add('neutral');
            emoji.textContent = '😐';
            label.textContent = 'Neutral';
        }

        // 2. Compound Meter
        const compound = result.scores.compound;
        // Map compound [-1.0, 1.0] to percentage [0%, 100%]
        const percentage = ((compound + 1) / 2) * 100;
        document.getElementById('meter-pointer').style.left = `${percentage}%`;
        document.getElementById('compound-score-val').textContent = compound.toFixed(4);

        // 3. Progress Bars
        const posPct = (result.scores.positive * 100).toFixed(1) + '%';
        const neuPct = (result.scores.neutral * 100).toFixed(1) + '%';
        const negPct = (result.scores.negative * 100).toFixed(1) + '%';

        document.getElementById('score-pos-pct').textContent = posPct;
        document.getElementById('score-neu-pct').textContent = neuPct;
        document.getElementById('score-neg-pct').textContent = negPct;

        document.getElementById('bar-pos').style.width = posPct;
        document.getElementById('bar-neu').style.width = neuPct;
        document.getElementById('bar-neg').style.width = negPct;

        // 3.5. Classification Reasoning & Drivers
        document.getElementById('classification-reasoning').innerHTML = getThresholdExplanation(result.sentiment, compound);

        const posList = document.getElementById('pos-drivers-list');
        posList.innerHTML = '';
        if (result.drivers.positive && result.drivers.positive.length > 0) {
            result.drivers.positive.forEach(d => {
                const pill = document.createElement('span');
                pill.className = 'driver-pill pos-pill';
                pill.innerHTML = `${escapeHtml(d.word)} <span class="pill-score">+${d.score.toFixed(1)}</span>`;
                posList.appendChild(pill);
            });
        } else {
            posList.innerHTML = '<span class="no-drivers-text">No significant positive words detected.</span>';
        }

        const negList = document.getElementById('neg-drivers-list');
        negList.innerHTML = '';
        if (result.drivers.negative && result.drivers.negative.length > 0) {
            result.drivers.negative.forEach(d => {
                const pill = document.createElement('span');
                pill.className = 'driver-pill neg-pill';
                pill.innerHTML = `${escapeHtml(d.word)} <span class="pill-score">${d.score.toFixed(1)}</span>`;
                negList.appendChild(pill);
            });
        } else {
            negList.innerHTML = '<span class="no-drivers-text">No significant negative words detected.</span>';
        }

        // 4. Sentence Heatmap Rendering
        const heatmapWrapper = document.getElementById('sentence-heatmap-wrapper');
        const heatmapText = document.getElementById('sentence-heatmap-text');
        const inspector = document.getElementById('sentence-inspector');
        
        if (inspector) inspector.classList.add('hidden'); // Clear inspector from previous run
        
        if (heatmapWrapper && heatmapText && result.sentences && result.sentences.length > 0) {
            heatmapWrapper.classList.remove('hidden');
            heatmapText.innerHTML = '';
            
            result.sentences.forEach(s => {
                const span = document.createElement('span');
                span.textContent = s.text + ' ';
                span.className = 'sentence-span';
                
                // Color codes based on individual sentence sentiments
                if (s.sentiment === 'Positive') {
                    span.classList.add('pos');
                } else if (s.sentiment === 'Negative') {
                    span.classList.add('neg');
                } else {
                    span.classList.add('neu');
                }
                
                // Inspector event binding
                span.addEventListener('click', () => {
                    heatmapText.querySelectorAll('.sentence-span').forEach(sp => sp.classList.remove('active'));
                    span.classList.add('active');
                    
                    if (inspector) {
                        inspector.classList.remove('hidden');
                        document.getElementById('inspector-text-val').textContent = `"${s.text}"`;
                        
                        const iLabel = document.getElementById('inspector-sent-label');
                        iLabel.textContent = s.sentiment;
                        iLabel.className = `inspector-sentiment ${s.sentiment.toLowerCase()}`;
                        
                        document.getElementById('inspector-pos').textContent = (s.scores.positive * 100).toFixed(1) + '%';
                        document.getElementById('inspector-neu').textContent = (s.scores.neutral * 100).toFixed(1) + '%';
                        document.getElementById('inspector-neg').textContent = (s.scores.negative * 100).toFixed(1) + '%';
                        document.getElementById('inspector-comp').textContent = s.scores.compound.toFixed(3);
                        
                        // Render sentence drivers
                        const sentDriversVal = document.getElementById('sentence-drivers-val');
                        if (sentDriversVal) {
                            sentDriversVal.innerHTML = '';
                            const posDrv = s.drivers.positive || [];
                            const negDrv = s.drivers.negative || [];
                            
                            if (posDrv.length === 0 && negDrv.length === 0) {
                                sentDriversVal.innerHTML = '<span class="no-drivers-text">No significant sentiment words in this sentence.</span>';
                            } else {
                                posDrv.forEach(d => {
                                    const pill = document.createElement('span');
                                    pill.className = 'driver-pill pos-pill';
                                    pill.innerHTML = `${escapeHtml(d.word)} <span class="pill-score">+${d.score.toFixed(1)}</span>`;
                                    sentDriversVal.appendChild(pill);
                                });
                                negDrv.forEach(d => {
                                    const pill = document.createElement('span');
                                    pill.className = 'driver-pill neg-pill';
                                    pill.innerHTML = `${escapeHtml(d.word)} <span class="pill-score">${d.score.toFixed(1)}</span>`;
                                    sentDriversVal.appendChild(pill);
                                });
                            }
                        }
                        
                        lucide.createIcons();
                    }
                });
                
                heatmapText.appendChild(span);
            });
        }

    } catch (error) {
        console.error("Error analyzing text:", error);
        alert(error.message);
    } finally {
        // Reset Button
        btn.disabled = false;
        btn.innerHTML = `<span>Analyze Sentiment</span><i data-lucide="arrow-right"></i>`;
        lucide.createIcons();
    }
}

// ----------------------------------------------------
// Bulk CSV Analysis - Drag & Drop & Upload Configuration
// ----------------------------------------------------
function setupDragAndDrop() {
    const dropZone = document.getElementById('drop-zone');
    
    if (!dropZone) return;

    // Track mouse movement to update glow center
    dropZone.addEventListener('mousemove', (e) => {
        const rect = dropZone.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        dropZone.style.setProperty('--mouse-x', `${x}px`);
        dropZone.style.setProperty('--mouse-y', `${y}px`);
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('dragover');
        }, false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleFile(files[0]);
        }
    }, false);
}

function handleFileSelect(event) {
    const files = event.target.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
}

function handleFile(file) {
    if (!file.name.endsWith('.csv')) {
        alert("Incorrect file format. Please upload a standard CSV file.");
        return;
    }
    
    selectedFile = file;

    // Display File Details
    document.getElementById('selected-filename').textContent = file.name;
    
    // Format Size
    let sizeStr = "";
    if (file.size < 1024 * 1024) {
        sizeStr = (file.size / 1024).toFixed(1) + " KB";
    } else {
        sizeStr = (file.size / (1024 * 1024)).toFixed(1) + " MB";
    }
    document.getElementById('selected-filesize').textContent = sizeStr;

    // Read CSV headers to populate column list
    const reader = new FileReader();
    reader.onload = function(e) {
        const content = e.target.result;
        // Read first line
        const endOfFirstLine = content.indexOf('\n');
        const firstLine = endOfFirstLine !== -1 ? content.substring(0, endOfFirstLine).trim() : content.trim();
        
        const headers = parseCSVHeaders(firstLine);
        
        // Populate select box
        const select = document.getElementById('column-select');
        select.innerHTML = '<option value="">-- Choose Column --</option>';
        
        headers.forEach(h => {
            const opt = document.createElement('option');
            opt.value = h;
            opt.textContent = h;
            select.appendChild(opt);
        });

        // Hide Drag Zone, Show config panel
        document.getElementById('drop-zone').classList.add('hidden');
        document.getElementById('file-config-panel').classList.remove('hidden');
    };
    reader.readAsText(file);
}

function parseCSVHeaders(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            result.push(current.replace(/^"|"$/g, '').trim());
            current = '';
        } else {
            current += char;
        }
    }
    result.push(current.replace(/^"|"$/g, '').trim());
    return result.filter(h => h.length > 0);
}

function resetBulkAnalysis() {
    selectedFile = null;
    analyzedData = [];
    filteredData = [];
    currentPage = 1;
    
    // Clear elements
    document.getElementById('csv-file-input').value = '';
    document.getElementById('column-select').innerHTML = '<option value="">-- Choose Column --</option>';
    document.getElementById('table-search').value = '';
    document.getElementById('sentiment-filter').value = 'all';

    // Show Drag Zone, Hide configs & dashboards
    document.getElementById('drop-zone').classList.remove('hidden');
    document.getElementById('file-config-panel').classList.add('hidden');
    document.getElementById('analysis-progress-wrapper').classList.add('hidden');
    document.getElementById('bulk-results-dashboard').classList.add('hidden');
    
    if (distributionChart) {
        distributionChart.destroy();
        distributionChart = null;
    }
}

// ----------------------------------------------------
// Bulk CSV Execution
// ----------------------------------------------------
async function runBulkAnalysis() {
    const column = document.getElementById('column-select').value;
    
    if (!selectedFile) {
        alert("Please select a file first.");
        return;
    }
    if (!column) {
        alert("Please select a text column to perform analysis.");
        return;
    }

    const configPanel = document.getElementById('file-config-panel');
    const progressWrapper = document.getElementById('analysis-progress-wrapper');
    const resultsDashboard = document.getElementById('bulk-results-dashboard');

    // Show Progress State
    configPanel.classList.add('hidden');
    progressWrapper.classList.remove('hidden');
    resultsDashboard.classList.add('hidden');

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('column', column);

    try {
        const response = await fetch('/api/analyze-csv', {
            method: 'POST',
            body: formData
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Failed to process bulk analysis");
        }

        // Cache results
        analyzedData = result.data;
        filteredData = [...analyzedData];
        currentPage = 1;

        // 1. Populate Metrics Cards
        document.getElementById('metric-total').textContent = result.summary.total.toLocaleString();
        document.getElementById('metric-positive').textContent = result.summary.positive.toLocaleString();
        document.getElementById('metric-neutral').textContent = result.summary.neutral.toLocaleString();
        document.getElementById('metric-negative').textContent = result.summary.negative.toLocaleString();
        
        document.getElementById('metric-positive-pct').textContent = `${result.summary.positive_pct}% of total`;
        document.getElementById('metric-neutral-pct').textContent = `${result.summary.neutral_pct}% of total`;
        document.getElementById('metric-negative-pct').textContent = `${result.summary.negative_pct}% of total`;
        
        const avgCompound = result.summary.avg_compound;
        const compoundCard = document.getElementById('metric-avg-compound');
        const verdictLabel = document.getElementById('health-verdict');
        
        compoundCard.textContent = avgCompound.toFixed(4);
        
        // Verdict styling & classification
        verdictLabel.className = 'verdict-value'; // Reset
        if (avgCompound >= 0.05) {
            verdictLabel.textContent = "Optimistic";
            verdictLabel.classList.add('text-positive');
        } else if (avgCompound <= -0.05) {
            verdictLabel.textContent = "Critical";
            verdictLabel.classList.add('text-negative');
        } else {
            verdictLabel.textContent = "Balanced";
            verdictLabel.classList.add('text-neutral');
        }

        // 2. Render Chart
        renderDistributionChart(result.summary.positive, result.summary.neutral, result.summary.negative);

        // 3. Render Data Table Preview
        renderDataTable();

        // Reveal Dashboard
        progressWrapper.classList.add('hidden');
        resultsDashboard.classList.remove('hidden');
        
        // Update styling of newly created icons
        lucide.createIcons();

    } catch (error) {
        console.error("Bulk Analysis Error:", error);
        alert("An error occurred during bulk analysis:\n" + error.message);
        
        // Revert to config screen
        progressWrapper.classList.add('hidden');
        configPanel.classList.remove('hidden');
    }
}

// ----------------------------------------------------
// Chart Rendering (Chart.js)
// ----------------------------------------------------
function renderDistributionChart(pos, neu, neg) {
    const ctx = document.getElementById('distribution-chart').getContext('2d');
    
    if (distributionChart) {
        distributionChart.destroy();
    }

    distributionChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Positive', 'Neutral', 'Negative'],
            datasets: [{
                data: [pos, neu, neg],
                backgroundColor: [
                    '#10b981', // Emerald
                    '#64748b', // Slate
                    '#f43f5e'  // Rose
                ],
                borderColor: '#131b2e',
                borderWidth: 3,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#94a3b8',
                        font: {
                            family: 'Plus Jakarta Sans',
                            size: 11,
                            weight: '500'
                        },
                        padding: 15
                    }
                }
            },
            cutout: '65%'
        }
    });
}

// ----------------------------------------------------
// Paginated Table & Filters
// ----------------------------------------------------
function renderDataTable() {
    const tableHeader = document.getElementById('preview-table-header');
    const tableBody = document.getElementById('preview-table-body');
    
    if (filteredData.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="100%" style="text-align: center; color: var(--text-muted); padding: 2rem;">No matching records found.</td></tr>`;
        updatePaginationDisplay(0, 0, 0);
        return;
    }

    // Determine Columns to Display
    // We display up to 4 original columns + the sentiment results columns
    const firstRow = filteredData[0];
    const excludedCols = ['sentiment', 'sentiment_compound', 'sentiment_positive', 'sentiment_negative', 'sentiment_neutral'];
    const originalKeys = Object.keys(firstRow).filter(k => !excludedCols.includes(k));
    
    // Cap original columns at 3 to keep table neat
    const displayKeys = originalKeys.slice(0, 3);
    const sentimentKeys = ['sentiment', 'sentiment_compound'];

    // 1. Build Header
    let headerHTML = '';
    displayKeys.forEach(k => {
        headerHTML += `<th>${escapeHtml(k)}</th>`;
    });
    headerHTML += `<th>Sentiment</th>`;
    headerHTML += `<th>Compound</th>`;
    tableHeader.innerHTML = headerHTML;

    // 2. Paginate Rows
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = Math.min(startIndex + pageSize, filteredData.length);
    const paginatedRows = filteredData.slice(startIndex, endIndex);

    // 3. Build Rows
    let bodyHTML = '';
    paginatedRows.forEach(row => {
        bodyHTML += `<tr>`;
        displayKeys.forEach(k => {
            // Truncate long text strings for neat rendering
            let val = row[k] === null ? '' : String(row[k]);
            if (val.length > 80) {
                val = val.substring(0, 77) + '...';
            }
            bodyHTML += `<td>${escapeHtml(val)}</td>`;
        });
        
        // Sentiment cells
        const sent = row['sentiment'];
        const comp = parseFloat(row['sentiment_compound']).toFixed(3);
        const sentClass = sent.toLowerCase();
        
        bodyHTML += `<td class="sentiment-cell ${sentClass}">${sent}</td>`;
        bodyHTML += `<td>${comp}</td>`;
        bodyHTML += `</tr>`;
    });
    tableBody.innerHTML = bodyHTML;

    updatePaginationDisplay(startIndex + 1, endIndex, filteredData.length);
}

function updatePaginationDisplay(start, end, total) {
    const info = document.getElementById('pagination-info');
    const display = document.getElementById('page-num-display');
    const prevBtn = document.getElementById('btn-page-prev');
    const nextBtn = document.getElementById('btn-page-next');
    
    if (total === 0) {
        info.textContent = "Showing 0 to 0 of 0 entries";
        display.textContent = "Page 1 of 1";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
    }

    info.textContent = `Showing ${start} to ${end} of ${total} entries`;
    
    const totalPages = Math.ceil(total / pageSize);
    display.textContent = `Page ${currentPage} of ${totalPages}`;
    
    prevBtn.disabled = currentPage === 1;
    nextBtn.disabled = currentPage === totalPages;
}

function changePage(direction) {
    const totalPages = Math.ceil(filteredData.length / pageSize);
    currentPage += direction;
    
    if (currentPage < 1) currentPage = 1;
    if (currentPage > totalPages) currentPage = totalPages;
    
    renderDataTable();
}

function handleTableSearch() {
    const query = document.getElementById('table-search').value.toLowerCase().trim();
    applyFilters(query, document.getElementById('sentiment-filter').value);
}

function handleSentimentFilter() {
    const val = document.getElementById('sentiment-filter').value;
    applyFilters(document.getElementById('table-search').value.toLowerCase().trim(), val);
}

function applyFilters(query, sentimentFilter) {
    filteredData = analyzedData.filter(row => {
        // 1. Sentiment filter match
        const matchesSentiment = (sentimentFilter === 'all') || (row['sentiment'] === sentimentFilter);
        
        // 2. Query search match
        let matchesQuery = true;
        if (query) {
            matchesQuery = Object.keys(row).some(k => {
                const val = row[k];
                return val !== null && String(val).toLowerCase().includes(query);
            });
        }
        
        return matchesSentiment && matchesQuery;
    });

    currentPage = 1;
    renderDataTable();
}

// ----------------------------------------------------
// CSV Download Generator
// ----------------------------------------------------
function downloadAnalyzedCSV() {
    if (analyzedData.length === 0) return;

    // Get headers
    const headers = Object.keys(analyzedData[0]);
    
    // Create CSV content rows
    const csvRows = [];
    csvRows.push(headers.map(h => escapeCsvField(h)).join(','));

    analyzedData.forEach(row => {
        const values = headers.map(h => {
            const val = row[h];
            return escapeCsvField(val === null ? '' : String(val));
        });
        csvRows.push(values.join(','));
    });

    const csvString = csvRows.join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    
    // Build download link
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    
    // Custom name: originalName_analyzed.csv
    let outName = "analyzed_dataset.csv";
    if (selectedFile) {
        outName = selectedFile.name.replace(/\.csv$/i, '') + "_analyzed.csv";
    }
    
    link.setAttribute("download", outName);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ----------------------------------------------------
// Utilities
// ----------------------------------------------------
function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

function escapeCsvField(field) {
    if (field.includes(',') || field.includes('"') || field.includes('\n') || field.includes('\r')) {
        return '"' + field.replace(/"/g, '""') + '"';
    }
    return field;
}
