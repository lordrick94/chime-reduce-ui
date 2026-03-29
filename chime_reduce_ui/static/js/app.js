/**
 * CHIME FRB Reduce UI - Frontend JavaScript
 */

// State
let currentJobId = null;
let eventSource = null;
let currentBrowsePath = '';
let currentFileBrowsePath = '';
let selectedSpecFile = null;
let resourcesList = [];
let highlightedIndex = -1;
let datesList = [];
let dateHighlightedIndex = -1;

// Host Analysis State
let discoveredFrbs = [];
let selectedHostFrb = null;
let hostAnalysisJobId = null;

// LocalStorage keys
const STORAGE_KEYS = {
    lastPath: 'chime_reduce_last_path',
};

// Help content for each option
const HELP_CONTENT = {
    resource: {
        title: "Resource",
        content: `<p>The observatory resource allocation (e.g., <code>Lick-2025B-5</code>, <code>Keck-2024B-1</code>).</p>
        <p>This is fetched from the FFFF-PZ database and determines which instrument configuration to use.</p>`
    },
    instrument: {
        title: "Instrument",
        content: `<p>The spectrograph instrument (auto-detected from the resource).</p>
        <p>Supported: <code>GMOS</code>, <code>KAST</code>, <code>LRIS</code>, <code>DEIMOS</code>, <code>Binospec</code>, <code>MOSFIRE</code></p>`
    },
    date: {
        title: "Observation Date",
        content: `<p>The date of the observations in <code>YYYY-MM-DD</code> format.</p>
        <p>This is used to locate the raw data directory: <code>{path}/{resource}/{date}/RAW/</code></p>`
    },
    path_dir: {
        title: "Data Path",
        content: `<p>The parent directory containing your reduction data.</p>
        <p>Expected structure:</p>
        <code>{path_dir}/{resource}/{date}/RAW/</code> - Raw data<br>
        <code>{path_dir}/{resource}/{date}/REDUX/</code> - Reduced data (created)`
    },
    quick_actions: {
        title: "Quick Actions",
        content: `<p>One-click buttons to run the full reduction pipeline:</p>
        <p><strong>With sensitivity:</strong> Builds PypeIt files, runs reduction, creates sensitivity functions from standard stars, applies flux calibration, coadds spectra, and runs Marz.</p>
        <p><strong>Without sensitivity:</strong> Same as above but skips sensitivity function creation (uses existing calibrations).</p>`
    },
    pipeline_steps: {
        title: "Pipeline Steps",
        content: `<p>Run individual steps of the reduction pipeline. Check the steps you want to run.</p>
        <p>Typical order: Download → Build → Run → Sens Func → Flux → Coadd → Marz</p>`
    },
    download: {
        title: "Download Data",
        content: `<p>Download raw data from the observatory archive (currently Gemini only).</p>
        <p><strong>Program IDs:</strong> Comma-separated list of program IDs to download.</p>
        <p><strong>Cookie file:</strong> Path to authentication cookie for the Gemini archive.</p>`
    },
    build_pypeit_files: {
        title: "Build PypeIt Files",
        content: `<p>Creates the <code>.pypeit</code> configuration files by running <code>pypeit_setup</code>.</p>
        <p>This analyzes your raw data and creates setup directories for each instrument configuration.</p>`
    },
    run_pypeit: {
        title: "Run PypeIt",
        content: `<p>Executes the main PypeIt reduction on all setup directories.</p>
        <p>This performs wavelength calibration, flat fielding, sky subtraction, and spectral extraction.</p>
        <p><strong>Skip QA:</strong> Disables interactive QA checks (wavelength calibration RMS, flexure).</p>`
    },
    create_sens_func: {
        title: "Create Sensitivity Functions",
        content: `<p>Creates sensitivity functions from standard star observations.</p>
        <p>PypeIt automatically identifies standard stars by matching coordinates to a library.</p>
        <p>The sensitivity function is used for flux calibration.</p>`
    },
    fluxing: {
        title: "Fluxing",
        content: `<p>Applies flux calibration to the extracted spectra using the sensitivity functions.</p>
        <p>Creates <code>.flux</code> files and runs <code>pypeit_flux_calib</code>.</p>`
    },
    coadding: {
        title: "Coadding",
        content: `<p>Combines multiple 1D spectra and applies telluric corrections.</p>
        <p><strong>Spat IDs:</strong> REQUIRED - The SPAT values for your targets. Use visualization tools to identify them first. For multiple targets, separate with comma (e.g., "0102,0268").</p>
        <p><strong>Spatial offset:</strong> Offset in arcsec to search for SPATs along the slit.</p>
        <p><strong>Single FRB:</strong> Only coadd spectra for this specific FRB (TNS name).</p>
        <p><strong>Multiple dates:</strong> Include data from other observation nights.</p>
        <p><strong>Ignore secondary:</strong> If finder shows 2 targets but you only provide 1 SPAT, automatically use it for primary only.</p>`
    },
    marz: {
        title: "Run Marz",
        content: `<p>Runs automatic redshift fitting using Marz.</p>
        <p><strong>Single FRB:</strong> Only run on this specific FRB.</p>
        <p><strong>Error pixels:</strong> Wavelength ranges to mask (e.g., <code>5577 5583 6300 6310</code> for sky lines).</p>
        <p><strong>Plot next best:</strong> Show the 3 best redshift solutions.</p>`
    },
    visualization: {
        title: "Visualization Tools",
        content: `<p>Tools to inspect your reduced spectra:</p>
        <p><strong>Show 2D Spectrum (GINGA):</strong> Opens the 2D spectrum in GINGA viewer. Use this to identify SPAT values for coadding.</p>
        <p><strong>Show 1D Spectrum:</strong> Opens the extracted 1D spectrum viewer.</p>
        <p><strong>List Slits/SPATs:</strong> Lists all available slits and SPAT IDs in a spec1d file.</p>
        <p>Select a <code>spec1d_*.fits</code> or <code>spec2d_*.fits</code> file from your Science directory.</p>`
    },
    upload: {
        title: "Upload to CANFAR",
        content: `<p>Upload your data to the CANFAR cloud storage.</p>
        <p><strong>Raw:</strong> Upload raw data files.</p>
        <p><strong>Reduced:</strong> Upload reduced data (REDUX directory).</p>
        <p><strong>Science:</strong> Upload final science products.</p>`
    },
    outsider: {
        title: "Outsider Mode",
        content: `<p>Enable this for FRBs that are not in the FFFF-PZ database.</p>
        <p>You will be prompted to manually enter the instrument name.</p>`
    },
    host_analysis: {
        title: "Host Analysis",
        content: `<p>Analyze FRB host galaxy spectra with multiple tools:</p>
        <p><strong>Workflow:</strong></p>
        <ol>
            <li>Click "Discover" to find FRBs with available coadded spectra</li>
            <li>Select an FRB from the dropdown</li>
            <li>Choose analysis options</li>
            <li>Click "Run Host Analysis"</li>
        </ol>
        <p>Results will appear below with plots and data tables.</p>`
    },
    host_frb: {
        title: "FRB Selection",
        content: `<p>Select an FRB with available coadded spectra.</p>
        <p>The dropdown shows FRBs found in your data path with the number of available spectra.</p>
        <p>Click "Discover" to search for FRBs in the current Resource/Date.</p>`
    },
    host_plot_spectrum: {
        title: "Spectrum Visualization",
        content: `<p>Create publication-quality spectrum plots with automatic flux/wavelength scaling.</p>
        <p><strong>Smoothing:</strong> Gaussian kernel sigma in pixels (0 = no smoothing). Values of 2-5 typically work well.</p>
        <p>The plot will include emission/absorption line identification if a redshift is provided.</p>`
    },
    host_run_ppxf: {
        title: "pPXF Stellar Population Analysis",
        content: `<p>Fit stellar population using pPXF (Penalized Pixel-Fitting):</p>
        <ul>
            <li>Stellar velocity and velocity dispersion</li>
            <li>Age and metallicity</li>
            <li>Stellar mass estimate</li>
            <li>Emission line measurements</li>
        </ul>
        <p><strong>Redshift:</strong> Required for pPXF fitting. Enter the host galaxy redshift.</p>
        <p><strong>Note:</strong> Requires MILES stellar templates (auto-downloaded).</p>`
    },
    host_run_bpt: {
        title: "BPT Diagram",
        content: `<p>Generate BPT (Baldwin-Phillips-Terlevich) diagram to classify galaxy ionization:</p>
        <ul>
            <li>Star-forming</li>
            <li>Composite</li>
            <li>AGN/Seyfert</li>
            <li>LINER</li>
        </ul>
        <p><strong>Requires:</strong> pPXF analysis to extract emission line fluxes.</p>`
    },
    host_run_sed: {
        title: "SED Fitting (CIGALE)",
        content: `<p>Fit spectral energy distribution using CIGALE:</p>
        <ul>
            <li>Star formation rate (SFR)</li>
            <li>Stellar mass</li>
            <li>Dust attenuation</li>
            <li>Age and metallicity</li>
        </ul>
        <p><strong>Note:</strong> Requires photometry from FFFF-PZ database.</p>
        <p><strong>Warning:</strong> CIGALE must be installed separately.</p>`
    }
};

// DOM Elements
const elements = {
    resource: document.getElementById('resource'),
    resourceDropdown: document.getElementById('resource-dropdown'),
    resourceAutocomplete: document.getElementById('resource-autocomplete'),
    instrument: document.getElementById('instrument'),
    date: document.getElementById('date'),
    dateDropdown: document.getElementById('date-dropdown'),
    dateAutocomplete: document.getElementById('date-autocomplete'),
    datePicker: document.getElementById('date-picker'),
    btnCalendar: document.getElementById('btn-calendar'),
    pathDir: document.getElementById('path_dir'),
    specFile: document.getElementById('spec_file'),
    btnRun: document.getElementById('btn-run'),
    btnCancel: document.getElementById('btn-cancel'),
    btnClear: document.getElementById('btn-clear'),
    btnFullWSens: document.getElementById('btn-full-w-sens'),
    btnFullWoutSens: document.getElementById('btn-full-wout-sens'),
    terminal: document.getElementById('output-terminal'),
    terminalContent: document.querySelector('.terminal-content'),
    connectionStatus: document.getElementById('connection-status'),
    autoScroll: document.getElementById('auto-scroll'),
    // Help panel
    helpPanel: document.getElementById('help-panel'),
    helpContent: document.getElementById('help-content'),
    helpClose: document.getElementById('help-close'),
    // Directory browse modal
    btnBrowse: document.getElementById('btn-browse'),
    browseModal: document.getElementById('browse-modal'),
    browsePathInput: document.getElementById('browse-path-input'),
    btnGo: document.getElementById('btn-go'),
    directoryList: document.getElementById('directory-list'),
    btnModalCancel: document.getElementById('btn-modal-cancel'),
    btnSelectPath: document.getElementById('btn-select-path'),
    modalClose: document.getElementById('modal-close'),
    // File browse modal
    btnBrowseSpec: document.getElementById('btn-browse-spec'),
    fileBrowseModal: document.getElementById('file-browse-modal'),
    fileBrowsePathInput: document.getElementById('file-browse-path-input'),
    fileBtnGo: document.getElementById('file-btn-go'),
    fileList: document.getElementById('file-list'),
    fileBtnModalCancel: document.getElementById('file-btn-modal-cancel'),
    fileBtnSelect: document.getElementById('file-btn-select'),
    fileModalClose: document.getElementById('file-modal-close'),
    // Visualization buttons
    btnShow2dspec: document.getElementById('btn-show-2dspec'),
    btnShow1dspec: document.getElementById('btn-show-1dspec'),
    btnListSlits: document.getElementById('btn-list-slits'),
    // SPAT lookup
    btnLookupSpats: document.getElementById('btn-lookup-spats'),
    spatResults: document.getElementById('spat-results'),
    // FRB dropdown (coadding)
    coaddFrb: document.getElementById('coadd_frb'),
    btnRefreshFrbs: document.getElementById('btn-refresh-frbs'),
    // FRB dropdown (marz)
    marzFrb: document.getElementById('single_FRB'),
    btnRefreshMarzFrbs: document.getElementById('btn-refresh-marz-frbs'),
    // Host Analysis elements
    hostFrb: document.getElementById('host_frb'),
    btnDiscoverFrbs: document.getElementById('btn-discover-frbs'),
    frbSpectraInfo: document.getElementById('frb-spectra-info'),
    spectrumSelection: document.getElementById('spectrum-selection'),
    spectrumCheckboxes: document.getElementById('spectrum-checkboxes'),
    btnRunHostAnalysis: document.getElementById('btn-run-host-analysis'),
    hostResultsContainer: document.getElementById('host-results-container'),
    hostResultsPlots: document.getElementById('host-results-plots'),
    hostResultsData: document.getElementById('host-results-data'),
};

// Pipeline stage checkboxes
const stageCheckboxes = [
    'download', 'build_pypeit_files', 'run_pypeit',
    'create_sens_func', 'fluxing', 'coadding', 'marz'
];

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadResources();
    setupEventListeners();
    setDefaultDate();
    loadSavedPath();
    updateRunButtonState();
});

// Load saved path from localStorage
function loadSavedPath() {
    const savedPath = localStorage.getItem(STORAGE_KEYS.lastPath);
    if (savedPath) {
        elements.pathDir.value = savedPath;
    }
}

// Save path to localStorage
function savePath(path) {
    if (path) {
        localStorage.setItem(STORAGE_KEYS.lastPath, path);
    }
}

// Load available resources
async function loadResources() {
    elements.resource.placeholder = 'Loading resources...';
    elements.resource.disabled = true;

    try {
        const response = await fetch('/api/resources');
        const data = await response.json();

        if (data.resources && data.resources.length > 0) {
            resourcesList = data.resources;
            elements.resource.placeholder = 'Type to search resources...';
        } else if (data.error) {
            appendOutput(`[Warning: ${data.error}]`, 'warning');
            elements.resource.placeholder = 'No resources available';
        }
    } catch (error) {
        appendOutput(`[Error loading resources: ${error.message}]`, 'error');
        elements.resource.placeholder = 'Error loading resources';
    } finally {
        elements.resource.disabled = false;
    }
}

// Filter and display matching resources
function filterResources(query) {
    const dropdown = elements.resourceDropdown;
    dropdown.innerHTML = '';
    highlightedIndex = -1;

    if (!query) {
        // Show all resources when input is focused but empty
        showResourceDropdown(resourcesList, '');
        return;
    }

    const lowerQuery = query.toLowerCase();
    const matches = resourcesList.filter(r => r.toLowerCase().includes(lowerQuery));

    showResourceDropdown(matches, query);
}

// Display resources in dropdown with highlighting
function showResourceDropdown(resources, query) {
    const dropdown = elements.resourceDropdown;
    dropdown.innerHTML = '';

    if (resources.length === 0) {
        dropdown.innerHTML = '<div class="autocomplete-no-results">No matching resources</div>';
        dropdown.classList.add('show');
        return;
    }

    resources.forEach((resource, index) => {
        const item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.dataset.value = resource;
        item.dataset.index = index;

        // Highlight matching text
        if (query) {
            const lowerResource = resource.toLowerCase();
            const lowerQuery = query.toLowerCase();
            const matchIndex = lowerResource.indexOf(lowerQuery);

            if (matchIndex >= 0) {
                const before = resource.substring(0, matchIndex);
                const match = resource.substring(matchIndex, matchIndex + query.length);
                const after = resource.substring(matchIndex + query.length);
                item.innerHTML = `${before}<span class="match">${match}</span>${after}`;
            } else {
                item.textContent = resource;
            }
        } else {
            item.textContent = resource;
        }

        item.addEventListener('click', () => selectResource(resource));
        item.addEventListener('mouseenter', () => {
            highlightedIndex = index;
            updateHighlight();
        });

        dropdown.appendChild(item);
    });

    dropdown.classList.add('show');
}

// Select a resource from the dropdown
function selectResource(resource) {
    elements.resource.value = resource;
    elements.resourceDropdown.classList.remove('show');
    highlightedIndex = -1;
    fetchInstrument(resource);
    updateRunButtonState();
}

// Update highlighted item in dropdown
function updateHighlight() {
    const items = elements.resourceDropdown.querySelectorAll('.autocomplete-item');
    items.forEach((item, index) => {
        item.classList.toggle('highlighted', index === highlightedIndex);
    });

    // Scroll highlighted item into view
    if (highlightedIndex >= 0 && items[highlightedIndex]) {
        items[highlightedIndex].scrollIntoView({ block: 'nearest' });
    }
}

// Setup autocomplete event listeners
function setupResourceAutocomplete() {
    // Input event - filter as user types
    elements.resource.addEventListener('input', (e) => {
        filterResources(e.target.value);
        updateRunButtonState();
    });

    // Focus event - show dropdown
    elements.resource.addEventListener('focus', () => {
        filterResources(elements.resource.value);
    });

    // Keyboard navigation
    elements.resource.addEventListener('keydown', (e) => {
        const dropdown = elements.resourceDropdown;
        const items = dropdown.querySelectorAll('.autocomplete-item');
        const isOpen = dropdown.classList.contains('show');

        if (!isOpen && e.key !== 'Escape') {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                filterResources(elements.resource.value);
                return;
            }
        }

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                if (highlightedIndex < items.length - 1) {
                    highlightedIndex++;
                    updateHighlight();
                }
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (highlightedIndex > 0) {
                    highlightedIndex--;
                    updateHighlight();
                }
                break;
            case 'Enter':
                e.preventDefault();
                if (highlightedIndex >= 0 && items[highlightedIndex]) {
                    selectResource(items[highlightedIndex].dataset.value);
                } else if (items.length === 1) {
                    // Auto-select if only one match
                    selectResource(items[0].dataset.value);
                }
                break;
            case 'Escape':
                dropdown.classList.remove('show');
                highlightedIndex = -1;
                break;
            case 'Tab':
                dropdown.classList.remove('show');
                highlightedIndex = -1;
                break;
        }
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!elements.resourceAutocomplete.contains(e.target)) {
            elements.resourceDropdown.classList.remove('show');
            highlightedIndex = -1;
        }
    });
}

// Fetch available dates for a resource
async function fetchAvailableDates() {
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value.trim();

    if (!pathDir || !resource || !resourcesList.includes(resource)) {
        datesList = [];
        return;
    }

    try {
        const response = await fetch('/api/list_dates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource }),
        });

        const data = await response.json();

        if (data.dates && data.dates.length > 0) {
            datesList = data.dates;
        } else {
            datesList = [];
        }
    } catch (error) {
        datesList = [];
    }
}

// Filter and display matching dates
function filterDates(query) {
    const dropdown = elements.dateDropdown;
    dropdown.innerHTML = '';
    dateHighlightedIndex = -1;

    if (datesList.length === 0) {
        // No dates found - still allow manual entry
        if (query) {
            dropdown.innerHTML = '<div class="autocomplete-no-results">No existing dates found. Enter manually.</div>';
            dropdown.classList.add('show');
        }
        return;
    }

    let matches;
    if (!query) {
        matches = datesList;
    } else {
        const lowerQuery = query.toLowerCase();
        matches = datesList.filter(d => d.toLowerCase().includes(lowerQuery));
    }

    showDateDropdown(matches, query);
}

// Display dates in dropdown with highlighting
function showDateDropdown(dates, query) {
    const dropdown = elements.dateDropdown;
    dropdown.innerHTML = '';

    if (dates.length === 0) {
        dropdown.innerHTML = '<div class="autocomplete-no-results">No matching dates</div>';
        dropdown.classList.add('show');
        return;
    }

    dates.forEach((date, index) => {
        const item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.dataset.value = date;
        item.dataset.index = index;

        // Highlight matching text
        if (query) {
            const lowerDate = date.toLowerCase();
            const lowerQuery = query.toLowerCase();
            const matchIndex = lowerDate.indexOf(lowerQuery);

            if (matchIndex >= 0) {
                const before = date.substring(0, matchIndex);
                const match = date.substring(matchIndex, matchIndex + query.length);
                const after = date.substring(matchIndex + query.length);
                item.innerHTML = `${before}<span class="match">${match}</span>${after}`;
            } else {
                item.textContent = date;
            }
        } else {
            item.textContent = date;
        }

        item.addEventListener('click', () => selectDate(date));
        item.addEventListener('mouseenter', () => {
            dateHighlightedIndex = index;
            updateDateHighlight();
        });

        dropdown.appendChild(item);
    });

    dropdown.classList.add('show');
}

// Select a date from the dropdown
function selectDate(date) {
    elements.date.value = date;
    elements.dateDropdown.classList.remove('show');
    dateHighlightedIndex = -1;
    updateRunButtonState();
}

// Update highlighted item in date dropdown
function updateDateHighlight() {
    const items = elements.dateDropdown.querySelectorAll('.autocomplete-item');
    items.forEach((item, index) => {
        item.classList.toggle('highlighted', index === dateHighlightedIndex);
    });

    if (dateHighlightedIndex >= 0 && items[dateHighlightedIndex]) {
        items[dateHighlightedIndex].scrollIntoView({ block: 'nearest' });
    }
}

// Setup date autocomplete event listeners
function setupDateAutocomplete() {
    // Input event - filter as user types
    elements.date.addEventListener('input', (e) => {
        filterDates(e.target.value);
        updateRunButtonState();
    });

    // Focus event - show dropdown
    elements.date.addEventListener('focus', async () => {
        await fetchAvailableDates();
        filterDates(elements.date.value);
    });

    // Keyboard navigation
    elements.date.addEventListener('keydown', (e) => {
        const dropdown = elements.dateDropdown;
        const items = dropdown.querySelectorAll('.autocomplete-item');
        const isOpen = dropdown.classList.contains('show');

        if (!isOpen && e.key !== 'Escape') {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                filterDates(elements.date.value);
                return;
            }
        }

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                if (dateHighlightedIndex < items.length - 1) {
                    dateHighlightedIndex++;
                    updateDateHighlight();
                }
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (dateHighlightedIndex > 0) {
                    dateHighlightedIndex--;
                    updateDateHighlight();
                }
                break;
            case 'Enter':
                e.preventDefault();
                if (dateHighlightedIndex >= 0 && items[dateHighlightedIndex]) {
                    selectDate(items[dateHighlightedIndex].dataset.value);
                } else if (items.length === 1) {
                    selectDate(items[0].dataset.value);
                }
                break;
            case 'Escape':
                dropdown.classList.remove('show');
                dateHighlightedIndex = -1;
                break;
            case 'Tab':
                dropdown.classList.remove('show');
                dateHighlightedIndex = -1;
                break;
        }
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!elements.dateAutocomplete.contains(e.target)) {
            elements.dateDropdown.classList.remove('show');
            dateHighlightedIndex = -1;
        }
    });
}

// Fetch instrument for selected resource
async function fetchInstrument(resource) {
    if (!resource) {
        elements.instrument.value = '';
        return;
    }

    elements.instrument.value = 'Loading...';

    try {
        const response = await fetch(`/api/instrument/${encodeURIComponent(resource)}`);
        const data = await response.json();

        if (data.instrument) {
            elements.instrument.value = data.instrument;
        } else if (data.error) {
            elements.instrument.value = 'Error';
            appendOutput(`[Warning: Could not fetch instrument - ${data.error}]`, 'warning');
        }
    } catch (error) {
        elements.instrument.value = 'Error';
        appendOutput(`[Error fetching instrument: ${error.message}]`, 'error');
    }
}

// Set default date placeholder (no longer auto-fills, shows existing dates instead)
function setDefaultDate() {
    // Date field now uses autocomplete to show existing dates
    // No default value set - user selects from available dates or enters manually
}

// Setup event listeners
function setupEventListeners() {
    // Resource autocomplete
    setupResourceAutocomplete();
    setupDateAutocomplete();

    // Calendar button - open native date picker
    elements.btnCalendar.addEventListener('click', () => {
        elements.datePicker.showPicker();
    });

    // Sync date picker value to text input
    elements.datePicker.addEventListener('change', (e) => {
        if (e.target.value) {
            elements.date.value = e.target.value;
            elements.dateDropdown.classList.remove('show');
            updateRunButtonState();
        }
    });

    // Form inputs - validate
    elements.pathDir.addEventListener('input', updateRunButtonState);

    // Run button
    elements.btnRun.addEventListener('click', startReduction);

    // Cancel button
    elements.btnCancel.addEventListener('click', cancelJob);

    // Clear output
    elements.btnClear.addEventListener('click', clearOutput);

    // Quick mode buttons
    elements.btnFullWSens.addEventListener('click', () => runQuickMode(true));
    elements.btnFullWoutSens.addEventListener('click', () => runQuickMode(false));

    // Upload all toggle
    document.getElementById('upload_all').addEventListener('change', (e) => {
        const others = ['upload_raw', 'upload_reduced', 'upload_science'];
        others.forEach(id => {
            document.getElementById(id).checked = false;
            document.getElementById(id).disabled = e.target.checked;
        });
    });

    // Directory browser
    elements.btnBrowse.addEventListener('click', openBrowseModal);
    elements.modalClose.addEventListener('click', closeBrowseModal);
    elements.btnModalCancel.addEventListener('click', closeBrowseModal);
    elements.btnSelectPath.addEventListener('click', selectCurrentPath);
    elements.btnGo.addEventListener('click', () => browseDirectory(elements.browsePathInput.value));
    elements.browsePathInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') browseDirectory(elements.browsePathInput.value);
    });
    elements.browseModal.addEventListener('click', (e) => {
        if (e.target === elements.browseModal) closeBrowseModal();
    });

    // File browser (for spec files)
    elements.btnBrowseSpec.addEventListener('click', openFileBrowseModal);
    elements.fileModalClose.addEventListener('click', closeFileBrowseModal);
    elements.fileBtnModalCancel.addEventListener('click', closeFileBrowseModal);
    elements.fileBtnSelect.addEventListener('click', selectSpecFile);
    elements.fileBtnGo.addEventListener('click', () => browseFiles(elements.fileBrowsePathInput.value));
    elements.fileBrowsePathInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') browseFiles(elements.fileBrowsePathInput.value);
    });
    elements.fileBrowseModal.addEventListener('click', (e) => {
        if (e.target === elements.fileBrowseModal) closeFileBrowseModal();
    });

    // Save path when it changes
    elements.pathDir.addEventListener('change', () => {
        savePath(elements.pathDir.value);
    });

    // Help buttons
    document.querySelectorAll('.help-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const helpKey = btn.dataset.help;
            if (helpKey && HELP_CONTENT[helpKey]) {
                showHelp(helpKey);
            }
        });
    });

    elements.helpClose.addEventListener('click', () => {
        elements.helpContent.innerHTML = '<p class="help-placeholder">Click any <span class="help-btn-example">?</span> button to see help for that option.</p>';
    });

    // Visualization tools
    elements.btnShow2dspec.addEventListener('click', () => runVisualization('show_2dspec'));
    elements.btnShow1dspec.addEventListener('click', () => runVisualization('show_1dspec'));
    elements.btnListSlits.addEventListener('click', () => runVisualization('list_slits'));

    // SPAT lookup button
    elements.btnLookupSpats.addEventListener('click', lookupSpats);

    // FRB refresh button (coadding - from science files)
    elements.btnRefreshFrbs.addEventListener('click', refreshFrbList);

    // FRB refresh button (marz - from coadded folders)
    elements.btnRefreshMarzFrbs.addEventListener('click', refreshMarzFrbList);

    // Auto-refresh Coadding FRB list when checkbox is checked
    document.getElementById('coadding').addEventListener('change', (e) => {
        if (e.target.checked) {
            refreshFrbList();
        }
    });

    // Auto-refresh Marz FRB list when checkbox is checked
    document.getElementById('marz').addEventListener('change', (e) => {
        if (e.target.checked) {
            refreshMarzFrbList();
        }
    });

    // Host Analysis event listeners
    elements.btnDiscoverFrbs.addEventListener('click', discoverFrbs);
    elements.hostFrb.addEventListener('change', onFrbSelected);
    elements.btnRunHostAnalysis.addEventListener('click', runHostAnalysis);

    // Enable/disable BPT based on pPXF selection
    document.getElementById('host_run_ppxf').addEventListener('change', (e) => {
        const bptCheckbox = document.getElementById('host_run_bpt');
        if (!e.target.checked) {
            bptCheckbox.checked = false;
            bptCheckbox.disabled = true;
        } else {
            bptCheckbox.disabled = false;
        }
    });

    // Show/hide options for host analysis steps
    ['host_plot_spectrum', 'host_run_ppxf', 'host_run_bpt'].forEach(id => {
        const checkbox = document.getElementById(id);
        const optionsDiv = document.getElementById(id + '-options');
        if (checkbox && optionsDiv) {
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    optionsDiv.style.display = 'block';
                } else {
                    optionsDiv.style.display = 'none';
                }
            });
        }
    });
}

// Show help content
function showHelp(key) {
    const help = HELP_CONTENT[key];
    if (help) {
        elements.helpContent.innerHTML = `<h4>${help.title}</h4>${help.content}`;
    }
}

// Update run button state based on form validity
function updateRunButtonState() {
    const resourceValue = elements.resource.value.trim();
    const isValidResource = resourceValue && resourcesList.includes(resourceValue);
    const dateValue = elements.date.value.trim();
    const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(dateValue);
    const isValid = isValidResource &&
                    isValidDate &&
                    elements.pathDir.value.trim();
    elements.btnRun.disabled = !isValid || currentJobId !== null;
}

// Build job configuration from form
function buildJobConfig() {
    const config = {
        resource: elements.resource.value,
        date: elements.date.value,
        path_dir: elements.pathDir.value.trim(),
    };

    // Pipeline stages
    stageCheckboxes.forEach(stage => {
        config[stage] = document.getElementById(stage).checked;
    });

    // Download options
    if (config.download) {
        const progids = document.getElementById('progids').value.trim();
        const cookieFile = document.getElementById('cookie_file').value.trim();
        if (progids) config.progids = progids;
        if (cookieFile) config.cookie_file = cookieFile;
    }

    // Coadding options
    if (config.coadding) {
        const coaddSpats = document.getElementById('coadd_spats').value.trim();
        const coaddCamera = document.getElementById('coadd_camera').value;
        const spatOffset = document.getElementById('spat_offset').value;
        const coaddFrb = document.getElementById('coadd_frb').value;
        if (coaddSpats) config.coadd_spats = coaddSpats;
        if (coaddCamera) config.coadd_camera = coaddCamera;
        if (spatOffset) config.spat_offset = parseFloat(spatOffset);
        config.multiple_dates = document.getElementById('multiple_dates').checked;
        if (coaddFrb) config.coadd_single_frb = coaddFrb;  // Use same backend param name
        config.no_telluric = document.getElementById('no_telluric').checked;
        config.ignore_secondary = document.getElementById('ignore_secondary').checked;
        config.use_boxcar = document.getElementById('use_boxcar').checked;
    }

    // Marz options
    if (config.marz) {
        config.plot_next_best = document.getElementById('plot_next_best').checked;
        const singleFrb = document.getElementById('single_FRB').value.trim();
        const errorPixels = document.getElementById('error_pixels_wav').value.trim();
        if (singleFrb) config.single_FRB = singleFrb;
        if (errorPixels) {
            config.error_pixels_wav = errorPixels.split(/\s+/).map(Number).filter(n => !isNaN(n));
        }
    }

    // Upload options
    config.upload_all = document.getElementById('upload_all').checked;
    if (!config.upload_all) {
        config.upload_raw = document.getElementById('upload_raw').checked;
        config.upload_reduced = document.getElementById('upload_reduced').checked;
        config.upload_science = document.getElementById('upload_science').checked;
    }

    // Other options
    config.outsider = document.getElementById('outsider').checked;
    config.no_qa = document.getElementById('no_qa').checked;

    return config;
}

// Start reduction job
async function startReduction() {
    const config = buildJobConfig();

    // Check at least one stage or upload option is selected
    const hasStage = stageCheckboxes.some(s => config[s]) ||
                     config.full_reduction_w_sens ||
                     config.full_reduction_wout_sens;
    const hasUpload = config.upload_all || config.upload_raw ||
                      config.upload_reduced || config.upload_science;

    if (!hasStage && !hasUpload) {
        appendOutput('[Error: Please select at least one pipeline stage or upload option]', 'error');
        return;
    }

    clearOutput();
    appendOutput('[Starting reduction job...]', 'info');

    try {
        const response = await fetch('/api/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config),
        });

        const data = await response.json();

        if (data.job_id) {
            currentJobId = data.job_id;
            appendOutput(`[Job ID: ${currentJobId}]`, 'info');
            setJobRunning(true);
            connectToStream(currentJobId);
        } else if (data.error) {
            appendOutput(`[Error: ${data.error}]`, 'error');
        }
    } catch (error) {
        appendOutput(`[Error starting job: ${error.message}]`, 'error');
    }
}

// Run quick mode
function runQuickMode(withSens) {
    // Clear all stages first
    stageCheckboxes.forEach(stage => {
        document.getElementById(stage).checked = false;
    });

    // Set the appropriate config
    const config = buildJobConfig();
    if (withSens) {
        config.full_reduction_w_sens = true;
    } else {
        config.full_reduction_wout_sens = true;
    }

    // Start the job
    startQuickReduction(config);
}

async function startQuickReduction(config) {
    if (!elements.resource.value || !elements.date.value || !elements.pathDir.value.trim()) {
        appendOutput('[Error: Please fill in Resource, Date, and Data Path]', 'error');
        return;
    }

    config.resource = elements.resource.value;
    config.date = elements.date.value;
    config.path_dir = elements.pathDir.value.trim();

    clearOutput();
    const mode = config.full_reduction_w_sens ? 'with sensitivity functions' : 'without sensitivity functions';
    appendOutput(`[Starting full reduction ${mode}...]`, 'info');

    try {
        const response = await fetch('/api/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config),
        });

        const data = await response.json();

        if (data.job_id) {
            currentJobId = data.job_id;
            appendOutput(`[Job ID: ${currentJobId}]`, 'info');
            setJobRunning(true);
            connectToStream(currentJobId);
        } else if (data.error) {
            appendOutput(`[Error: ${data.error}]`, 'error');
        }
    } catch (error) {
        appendOutput(`[Error starting job: ${error.message}]`, 'error');
    }
}

// Connect to SSE stream
function connectToStream(jobId) {
    if (eventSource) {
        eventSource.close();
    }

    setConnectionStatus('connected', 'Running');
    eventSource = new EventSource(`/api/stream/${jobId}`);

    eventSource.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === 'output') {
            appendOutput(data.line);
        } else if (data.type === 'status') {
            handleJobComplete(data.status);
        }
    };

    eventSource.onerror = () => {
        eventSource.close();
        setConnectionStatus('disconnected', 'Disconnected');
        if (currentJobId) {
            appendOutput('[Connection lost, checking job status...]', 'warning');
            checkJobStatus();
        }
    };
}

// Check job status when connection lost
async function checkJobStatus() {
    if (!currentJobId) return;

    try {
        const response = await fetch(`/api/status/${currentJobId}`);
        const data = await response.json();

        if (data.status && data.status !== 'running' && data.status !== 'pending') {
            handleJobComplete(data.status);
        }
    } catch (error) {
        appendOutput(`[Error checking status: ${error.message}]`, 'error');
    }
}

// Handle job completion
function handleJobComplete(status) {
    if (eventSource) {
        eventSource.close();
        eventSource = null;
    }

    const statusMsg = status === 'completed' ? 'completed successfully' :
                      status === 'cancelled' ? 'cancelled' :
                      'failed';
    const statusClass = status === 'completed' ? 'success' :
                        status === 'cancelled' ? 'warning' : 'error';

    appendOutput(`[Job ${statusMsg}]`, statusClass);
    setJobRunning(false);
    setConnectionStatus('disconnected', 'Idle');
    currentJobId = null;
}

// Cancel current job
async function cancelJob() {
    if (!currentJobId) return;

    try {
        const response = await fetch(`/api/cancel/${currentJobId}`, { method: 'POST' });
        const data = await response.json();

        if (data.error) {
            appendOutput(`[Error cancelling: ${data.error}]`, 'error');
        }
    } catch (error) {
        appendOutput(`[Error cancelling job: ${error.message}]`, 'error');
    }
}

// UI state updates
function setJobRunning(running) {
    elements.btnRun.disabled = running;
    elements.btnCancel.disabled = !running;
    elements.btnFullWSens.disabled = running;
    elements.btnFullWoutSens.disabled = running;

    // Disable form inputs while running
    elements.resource.disabled = running;
    elements.date.disabled = running;
    elements.pathDir.disabled = running;

    // Close autocomplete dropdowns when job starts
    if (running) {
        elements.resourceDropdown.classList.remove('show');
        elements.dateDropdown.classList.remove('show');
    }
}

function setConnectionStatus(state, text) {
    elements.connectionStatus.className = `status-indicator ${state}`;
    elements.connectionStatus.textContent = text;
}

// Terminal output - batched for performance
let outputBuffer = [];
let flushScheduled = false;
let scrollScheduled = false;

function appendOutput(text, type = '') {
    outputBuffer.push({ text, type });

    if (!flushScheduled) {
        flushScheduled = true;
        requestAnimationFrame(flushOutputBuffer);
    }
}

function flushOutputBuffer() {
    flushScheduled = false;

    if (outputBuffer.length === 0) return;

    // Use DocumentFragment for batch DOM insertion
    const fragment = document.createDocumentFragment();

    for (const { text, type } of outputBuffer) {
        const line = document.createElement('div');
        line.className = `output-line ${type}`;
        line.textContent = text;
        fragment.appendChild(line);
    }

    elements.terminalContent.appendChild(fragment);
    outputBuffer = [];

    // Throttle scrolling to once per frame
    if (elements.autoScroll.checked && !scrollScheduled) {
        scrollScheduled = true;
        requestAnimationFrame(() => {
            elements.terminal.scrollTop = elements.terminal.scrollHeight;
            scrollScheduled = false;
        });
    }
}

function clearOutput() {
    outputBuffer = [];
    elements.terminalContent.innerHTML = '';
}

// ========== Directory Browser Functions ==========

function openBrowseModal() {
    elements.browseModal.style.display = 'flex';
    const startPath = elements.pathDir.value || localStorage.getItem(STORAGE_KEYS.lastPath) || '~';
    browseDirectory(startPath);
}

function closeBrowseModal() {
    elements.browseModal.style.display = 'none';
}

function selectCurrentPath() {
    if (currentBrowsePath) {
        elements.pathDir.value = currentBrowsePath;
        savePath(currentBrowsePath);
        updateRunButtonState();
    }
    closeBrowseModal();
}

async function browseDirectory(path) {
    elements.directoryList.innerHTML = '<div class="loading">Loading...</div>';

    try {
        const response = await fetch(`/api/browse?path=${encodeURIComponent(path)}`);
        const data = await response.json();

        if (data.error) {
            elements.directoryList.innerHTML = `<div class="error">${data.error}</div>`;
            return;
        }

        currentBrowsePath = data.current_path;
        elements.browsePathInput.value = currentBrowsePath;

        elements.directoryList.innerHTML = '';

        if (data.entries.length === 0) {
            elements.directoryList.innerHTML = '<div class="empty">No subdirectories</div>';
            return;
        }

        data.entries.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'directory-item';
            item.innerHTML = `
                <span class="folder-icon">📁</span>
                <span class="folder-name">${entry.name}</span>
            `;
            item.addEventListener('click', () => browseDirectory(entry.path));
            elements.directoryList.appendChild(item);
        });

    } catch (error) {
        elements.directoryList.innerHTML = `<div class="error">Error: ${error.message}</div>`;
    }
}

// ========== File Browser Functions (for spec files) ==========

function openFileBrowseModal() {
    elements.fileBrowseModal.style.display = 'flex';
    // Start from path_dir/resource/date/REDUX if possible, otherwise home
    let startPath = elements.pathDir.value || '~';
    if (elements.resource.value && elements.date.value && elements.pathDir.value) {
        startPath = `${elements.pathDir.value}/${elements.resource.value}/${elements.date.value}/REDUX`;
    }
    browseFiles(startPath);
}

function closeFileBrowseModal() {
    elements.fileBrowseModal.style.display = 'none';
    selectedSpecFile = null;
}

function selectSpecFile() {
    if (selectedSpecFile) {
        elements.specFile.value = selectedSpecFile;
    }
    closeFileBrowseModal();
}

async function browseFiles(path) {
    elements.fileList.innerHTML = '<div class="loading">Loading...</div>';
    selectedSpecFile = null;

    try {
        const response = await fetch(`/api/browse_files?path=${encodeURIComponent(path)}`);
        const data = await response.json();

        if (data.error) {
            elements.fileList.innerHTML = `<div class="error">${data.error}</div>`;
            return;
        }

        currentFileBrowsePath = data.current_path;
        elements.fileBrowsePathInput.value = currentFileBrowsePath;

        elements.fileList.innerHTML = '';

        if (data.entries.length === 0) {
            elements.fileList.innerHTML = '<div class="empty">No files or directories</div>';
            return;
        }

        data.entries.forEach(entry => {
            const item = document.createElement('div');
            item.className = entry.is_dir ? 'directory-item' : 'file-item';
            const icon = entry.is_dir ? '📁' : '📄';
            item.innerHTML = `
                <span class="${entry.is_dir ? 'folder-icon' : 'file-icon'}">${icon}</span>
                <span class="${entry.is_dir ? 'folder-name' : 'file-name'}">${entry.name}</span>
            `;

            if (entry.is_dir) {
                item.addEventListener('click', () => browseFiles(entry.path));
            } else {
                item.addEventListener('click', () => {
                    // Deselect previous
                    document.querySelectorAll('.file-item.selected').forEach(el => el.classList.remove('selected'));
                    item.classList.add('selected');
                    selectedSpecFile = entry.path;
                });
                item.addEventListener('dblclick', () => {
                    selectedSpecFile = entry.path;
                    selectSpecFile();
                });
            }
            elements.fileList.appendChild(item);
        });

    } catch (error) {
        elements.fileList.innerHTML = `<div class="error">Error: ${error.message}</div>`;
    }
}

// ========== Visualization Functions ==========

async function runVisualization(command) {
    const filePath = elements.specFile.value.trim();

    if (!filePath) {
        appendOutput('[Error: Please select a spectrum file first]', 'error');
        return;
    }

    appendOutput(`[Running ${command} on ${filePath}...]`, 'info');

    try {
        const response = await fetch('/api/visualize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command, file_path: filePath }),
        });

        const data = await response.json();

        if (data.error) {
            appendOutput(`[Error: ${data.error}]`, 'error');
        } else if (data.status === 'launched') {
            appendOutput(`[Launched: ${data.command}]`, 'success');
            appendOutput('[Check for GINGA window]', 'info');
        } else if (data.output !== undefined) {
            // For list_slits command
            appendOutput('[Slits/SPATs in file:]', 'info');
            data.output.split('\n').forEach(line => {
                if (line.trim()) appendOutput(line);
            });
        }
    } catch (error) {
        appendOutput(`[Error: ${error.message}]`, 'error');
    }
}

// Lookup available SPATs in spec1d files
async function lookupSpats() {
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    if (!pathDir || !resource || !date) {
        elements.spatResults.innerHTML = '<div class="spat-error">Please fill in Resource, Date, and Path first</div>';
        elements.spatResults.style.display = 'block';
        return;
    }

    // Use the FRB dropdown value as filter
    const frbFilter = elements.coaddFrb.value;

    elements.btnLookupSpats.disabled = true;
    elements.btnLookupSpats.textContent = '...';
    elements.spatResults.innerHTML = '<div class="spat-loading">Searching for spec1d files...</div>';
    elements.spatResults.style.display = 'block';

    try {
        const response = await fetch('/api/lookup_spats', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource, date, frb_filter: frbFilter }),
        });

        const data = await response.json();

        if (data.error) {
            elements.spatResults.innerHTML = `<div class="spat-error">${data.error}</div>`;
        } else if (data.results && data.results.length > 0) {
            // Group results by camera
            const byCamera = {};
            data.results.forEach(result => {
                const camera = result.camera || 'unknown';
                if (!byCamera[camera]) {
                    byCamera[camera] = [];
                }
                byCamera[camera].push(result);
            });

            let html = '<div class="spat-list">';
            for (const [camera, results] of Object.entries(byCamera)) {
                // Camera header with friendly name
                const cameraLabel = camera.replace('shane_kast_', '').replace('_', ' ').toUpperCase();
                html += `<div class="spat-camera-group" data-camera="${camera}">`;
                html += `<div class="spat-camera-header">📷 ${cameraLabel} <span class="camera-full">(${camera})</span></div>`;

                results.forEach(result => {
                    html += `<div class="spat-file">`;
                    html += `<div class="spat-filename">${result.target}: ${result.file}</div>`;
                    if (result.error) {
                        html += `<div class="spat-error">${result.error}</div>`;
                    } else if (result.spats && result.spats.length > 0) {
                        html += '<div class="spat-items">';
                        result.spats.forEach(spat => {
                            html += `<span class="spat-item" data-spat="${spat.spat_id}" data-camera="${camera}" title="Click to use SPAT ${spat.spat_id} for ${camera}">${spat.spat_id}</span>`;
                        });
                        html += '</div>';
                    } else {
                        html += '<div class="spat-none">No SPATs found</div>';
                    }
                    html += '</div>';
                });
                html += '</div>';
            }
            html += '</div>';
            elements.spatResults.innerHTML = html;

            // Populate camera dropdown with discovered cameras
            const cameraSelect = document.getElementById('coadd_camera');
            cameraSelect.innerHTML = '<option value="">All cameras</option>';
            for (const camera of Object.keys(byCamera)) {
                const option = document.createElement('option');
                option.value = camera;
                const label = camera.replace('shane_kast_', '').toUpperCase();
                option.textContent = `${label} (${camera})`;
                cameraSelect.appendChild(option);
            }

            // Add click handlers to SPAT items
            document.querySelectorAll('.spat-item').forEach(item => {
                item.addEventListener('click', () => {
                    const spatId = item.dataset.spat;
                    const camera = item.dataset.camera;

                    // Get short camera name (e.g., "blue" from "shane_kast_blue")
                    const cameraShort = camera.includes('blue') ? 'blue' : camera.includes('red') ? 'red' : camera;

                    // Build camera:spat format for multi-camera support
                    const spatsInput = document.getElementById('coadd_spats');
                    const currentValue = spatsInput.value.trim();

                    // Parse existing value to check if this camera is already set
                    const parts = currentValue.split(',').map(s => s.trim()).filter(s => s);
                    const existingMap = {};
                    parts.forEach(part => {
                        if (part.includes(':')) {
                            const [cam, spat] = part.split(':');
                            existingMap[cam] = spat;
                        }
                    });

                    // Update or add this camera's spat
                    existingMap[cameraShort] = spatId;

                    // Rebuild the string
                    const newParts = Object.entries(existingMap).map(([cam, spat]) => `${cam}:${spat}`);
                    spatsInput.value = newParts.join(',');

                    // Mark this item as selected
                    document.querySelectorAll(`.spat-item[data-camera="${camera}"]`).forEach(el => el.classList.remove('selected'));
                    item.classList.add('selected');

                    // Set camera selector to "All cameras" when using multi-camera format
                    const cameraSelect = document.getElementById('coadd_camera');
                    if (Object.keys(existingMap).length > 1) {
                        cameraSelect.value = '';  // All cameras
                    } else {
                        cameraSelect.value = camera;
                    }
                });
            });
        } else {
            elements.spatResults.innerHTML = '<div class="spat-none">No spec1d files found</div>';
        }
    } catch (error) {
        elements.spatResults.innerHTML = `<div class="spat-error">Error: ${error.message}</div>`;
    } finally {
        elements.btnLookupSpats.disabled = false;
        elements.btnLookupSpats.textContent = '🔍 Lookup SPATs';
    }
}

// Refresh FRB list from science files
async function refreshFrbList() {
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    if (!pathDir || !resource || !date) {
        return;
    }

    elements.btnRefreshFrbs.disabled = true;
    elements.btnRefreshFrbs.textContent = '...';

    try {
        const response = await fetch('/api/list_frbs_from_files', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource, date }),
        });

        const data = await response.json();

        // Clear and repopulate dropdown
        elements.coaddFrb.innerHTML = '<option value="">All FRBs</option>';

        if (data.frbs && data.frbs.length > 0) {
            data.frbs.forEach(frb => {
                const option = document.createElement('option');
                option.value = frb;
                option.textContent = frb;
                elements.coaddFrb.appendChild(option);
            });
        }
    } catch (error) {
        console.error('Error refreshing FRB list:', error);
    } finally {
        elements.btnRefreshFrbs.disabled = false;
        elements.btnRefreshFrbs.textContent = '🔄';
    }
}

// Refresh Marz FRB list from coadded FRB folders
async function refreshMarzFrbList() {
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    if (!pathDir || !resource || !date) {
        return;
    }

    elements.btnRefreshMarzFrbs.disabled = true;
    elements.btnRefreshMarzFrbs.textContent = '...';

    try {
        const response = await fetch('/api/list_frb_folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource, date }),
        });

        const data = await response.json();

        // Clear and repopulate dropdown
        elements.marzFrb.innerHTML = '<option value="">All FRBs</option>';

        if (data.frbs && data.frbs.length > 0) {
            data.frbs.forEach(frb => {
                const option = document.createElement('option');
                option.value = frb;
                option.textContent = frb;
                elements.marzFrb.appendChild(option);
            });
        }
    } catch (error) {
        console.error('Error refreshing Marz FRB list:', error);
    } finally {
        elements.btnRefreshMarzFrbs.disabled = false;
        elements.btnRefreshMarzFrbs.textContent = '🔄';
    }
}

// ========== Host Analysis Functions ==========

async function discoverFrbs() {
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    if (!pathDir || !resource || !date) {
        appendOutput('[Host Analysis Error: Please fill in Resource, Date, and Path first]', 'error');
        return;
    }

    // Check if path already contains resource and date (common mistake)
    if (pathDir.includes(resource) && pathDir.includes(date)) {
        appendOutput('[Host Analysis Warning: Data Path appears to already contain Resource and Date]', 'warning');
        appendOutput(`[Host Analysis: Data Path should be just the base directory (e.g., /path/to/REDUCTION)]`, 'warning');
        appendOutput('[Host Analysis: The system automatically appends /{Resource}/{Date}]', 'info');
    }

    elements.btnDiscoverFrbs.disabled = true;
    elements.btnDiscoverFrbs.textContent = 'Searching...';

    try {
        const response = await fetch('/api/host/discover_frbs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource, date }),
        });

        const data = await response.json();

        if (data.error) {
            appendOutput(`[Host Analysis Error: ${data.error}]`, 'error');
            return;
        }

        discoveredFrbs = data.frbs || [];

        // Populate FRB dropdown
        elements.hostFrb.innerHTML = '<option value="">Select FRB...</option>';

        if (discoveredFrbs.length === 0) {
            appendOutput('[Host Analysis: No FRB directories found]', 'warning');
            elements.hostFrb.disabled = true;
            elements.btnRunHostAnalysis.disabled = true;
        } else {
            discoveredFrbs.forEach(frb => {
                const option = document.createElement('option');
                option.value = frb.frb_name;
                option.textContent = `${frb.frb_name} (${frb.spectra_count} spectra)`;
                elements.hostFrb.appendChild(option);
            });
            elements.hostFrb.disabled = false;
            appendOutput(`[Host Analysis: Found ${discoveredFrbs.length} FRB(s) with spectra]`, 'success');
        }
    } catch (error) {
        appendOutput(`[Host Analysis Error: ${error.message}]`, 'error');
    } finally {
        elements.btnDiscoverFrbs.disabled = false;
        elements.btnDiscoverFrbs.textContent = '🔍 Discover';
    }
}

async function onFrbSelected(e) {
    const frbName = e.target.value;
    if (!frbName) {
        elements.frbSpectraInfo.style.display = 'none';
        elements.spectrumSelection.style.display = 'none';
        elements.btnRunHostAnalysis.disabled = true;
        return;
    }

    selectedHostFrb = frbName;

    // Fetch spectra details
    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    try {
        const response = await fetch(`/api/host/get_spectra/${frbName}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path_dir: pathDir, resource, date }),
        });

        const data = await response.json();

        if (data.spectra && data.spectra.length > 0) {
            let infoHtml = `<strong>Found ${data.spectra.length} spectra:</strong><br>`;
            elements.frbSpectraInfo.innerHTML = infoHtml;
            elements.frbSpectraInfo.style.display = 'block';

            // Create checkboxes for spectrum selection
            let checkboxesHtml = '';
            data.spectra.forEach((spec, idx) => {
                const specId = `spectrum_${idx}`;
                const checked = idx === 0 && spec.instrument.includes('stitched') ? 'checked' :
                               idx === 0 ? 'checked' : ''; // Auto-select first spectrum
                checkboxesHtml += `
                    <label class="mini-checkbox">
                        <input type="checkbox" id="${specId}" value="${spec.filename}" ${checked}>
                        <span><strong>${spec.instrument}:</strong> ${spec.filename}</span>
                    </label>
                `;
            });
            elements.spectrumCheckboxes.innerHTML = checkboxesHtml;
            elements.spectrumSelection.style.display = 'block';
            elements.btnRunHostAnalysis.disabled = false;
        }
    } catch (error) {
        console.error('Error fetching spectra:', error);
    }
}

async function runHostAnalysis() {
    if (!selectedHostFrb) {
        appendOutput('[Host Analysis Error: Please select an FRB first]', 'error');
        return;
    }

    const pathDir = elements.pathDir.value.trim();
    const resource = elements.resource.value;
    const date = elements.date.value.trim();

    // Get selected spectra
    const selectedSpectra = [];
    const checkboxes = elements.spectrumCheckboxes.querySelectorAll('input[type="checkbox"]:checked');
    checkboxes.forEach(cb => {
        selectedSpectra.push(cb.value);
    });

    if (selectedSpectra.length === 0) {
        appendOutput('[Host Analysis Error: Please select at least one spectrum]', 'error');
        return;
    }

    // Build analysis config
    const config = {
        frb_name: selectedHostFrb,
        path_dir: pathDir,
        resource,
        date,
        selected_spectra: selectedSpectra,
        analyses: {
            plot_spectrum: document.getElementById('host_plot_spectrum').checked,
            run_ppxf: document.getElementById('host_run_ppxf').checked,
            run_bpt: document.getElementById('host_run_bpt').checked,
            run_sed: document.getElementById('host_run_sed').checked,
        },
        params: {
            plot_smoothing: parseFloat(document.getElementById('plot_smoothing').value) || 0,
            ppxf_redshift: parseFloat(document.getElementById('ppxf_redshift').value) || null,
        }
    };

    // Check at least one analysis selected
    const hasAnalysis = Object.values(config.analyses).some(v => v);
    if (!hasAnalysis) {
        appendOutput('[Host Analysis Error: Please select at least one analysis]', 'error');
        return;
    }

    appendOutput('[Starting host analysis...]', 'info');

    try {
        const response = await fetch('/api/host/run_analysis', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config),
        });

        const data = await response.json();

        if (data.job_id) {
            hostAnalysisJobId = data.job_id;
            appendOutput(`[Host Analysis Job ID: ${hostAnalysisJobId}]`, 'info');
            connectToStream(hostAnalysisJobId);
            pollHostResults(hostAnalysisJobId);
        } else if (data.error) {
            appendOutput(`[Error: ${data.error}]`, 'error');
        }
    } catch (error) {
        appendOutput(`[Error: ${error.message}]`, 'error');
    }
}

function pollHostResults(jobId) {
    const pollInterval = setInterval(async () => {
        try {
            const response = await fetch(`/api/host/results/${jobId}`);
            const data = await response.json();

            if (data.status === 'completed') {
                clearInterval(pollInterval);
                if (data.results) {
                    displayHostResults(data.results, jobId);
                }
            } else if (data.status === 'failed' || data.status === 'cancelled') {
                clearInterval(pollInterval);
            }
        } catch (error) {
            console.error('Error polling results:', error);
        }
    }, 2000);
}

function displayHostResults(results, jobId) {
    elements.hostResultsContainer.style.display = 'block';

    // Display plots
    const plotsHtml = Object.entries(results.plots || {}).map(([type, path]) => {
        return `
            <div class="result-plot">
                <h4>${formatPlotTitle(type)}</h4>
                <img src="/api/host/plot/${jobId}/${type}" alt="${type}">
            </div>
        `;
    }).join('');
    elements.hostResultsPlots.innerHTML = plotsHtml;

    // Display data tables
    let dataHtml = '';
    if (results.ppxf_results) {
        dataHtml += formatPpxfResults(results.ppxf_results);
    }
    if (results.bpt_classification) {
        dataHtml += `<p style="margin-top: 1rem;"><strong>BPT Classification:</strong> ${results.bpt_classification.classification}</p>`;
    }
    elements.hostResultsData.innerHTML = dataHtml;

    appendOutput('[Host Analysis completed - results displayed above]', 'success');

    // Scroll to results
    elements.hostResultsContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function formatPlotTitle(type) {
    const titles = {
        'spectrum_plot': 'Spectrum Visualization',
        'spectrum_plot_KASTb': 'Spectrum (Blue)',
        'spectrum_plot_KASTr': 'Spectrum (Red)',
        'spectrum_plot_0': 'Spectrum',
        'spectrum_plot_1': 'Spectrum (Alt)',
        'ppxf_fit': 'pPXF Stellar Population Fit',
        'bpt_diagram': 'BPT Diagram',
        'sed_fit': 'SED Fit'
    };
    return titles[type] || type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function formatPpxfResults(ppxfData) {
    if (!ppxfData.results || ppxfData.results.length === 0) {
        return '<p>No pPXF results available</p>';
    }

    let html = '<table class="results-table">';
    html += '<tr><th colspan="2">pPXF Results</th></tr>';

    // If multiple instruments, show all
    ppxfData.results.forEach((result, i) => {
        if (ppxfData.results.length > 1) {
            html += `<tr><td colspan="2" style="font-weight: bold; background: var(--bg-secondary);">${result.instrument || `Spectrum ${i + 1}`}</td></tr>`;
        }

        html += `<tr><td>Redshift</td><td>${ppxfData.redshift.toFixed(4)}</td></tr>`;
        if (result.velocity !== null) html += `<tr><td>Velocity</td><td>${result.velocity.toFixed(1)} km/s</td></tr>`;
        if (result.sigma !== null) html += `<tr><td>Velocity Dispersion</td><td>${result.sigma.toFixed(1)} km/s</td></tr>`;
        if (result.metallicity !== null) html += `<tr><td>Metallicity [M/H]</td><td>${result.metallicity.toFixed(2)}</td></tr>`;
        if (result.age_gyr !== null) html += `<tr><td>Age</td><td>${result.age_gyr.toFixed(2)} Gyr</td></tr>`;
        if (result.log_mstar !== null) html += `<tr><td>Log Stellar Mass</td><td>${result.log_mstar.toFixed(2)} M☉</td></tr>`;
        if (result.chi2_dof !== null) html += `<tr><td>Chi²/DOF</td><td>${result.chi2_dof.toFixed(2)}</td></tr>`;
    });

    html += '</table>';
    return html;
}
