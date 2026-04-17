let problems = [];
let currentIndex = 0;
let correctCount = 0;
let wrongCount = 0;
let activeProjectConfig = null;
let currentPracticeSelection = null;
let savedPracticeSettings = null;
let lastPersistedPracticeSettingsJson = null;
let isSubmittingAnswer = false;
let wrongProblemRecords = [];

// Multi-project settings state
let projectConfigsMap = {};
let projectSettingsMap = {};
let currentActiveTabProject = null;

function isWordProblem(problem) {
    if (!problem) {
        return false;
    }

    const problemType = problem.type || '';
    const questionText = problem.question || '';
    return problemType.includes('应用题') || questionText.length > 24;
}

function updateProblemPresentation(problem) {
    const questionElement = document.getElementById('question');
    const containerElement = document.getElementById('problem-container');
    const wordProblem = isWordProblem(problem);

    questionElement.classList.toggle('word-problem', wordProblem);
    containerElement.classList.toggle('word-problem', wordProblem);
}

function setSavedPracticeSettings(settings) {
    savedPracticeSettings = settings || null;
    lastPersistedPracticeSettingsJson = settings ? JSON.stringify(settings) : null;
}

function getCurrentPracticeSettingsPayload() {
    const countInput = document.getElementById('problem-count');
    const typeSelect = document.getElementById('problem-type');
    if (!countInput || !typeSelect) {
        return null;
    }

    const min = parseInt(countInput.min || '1', 10);
    const max = parseInt(countInput.max || '500', 10);
    const parsedCount = parseInt(countInput.value, 10);
    const count = Number.isNaN(parsedCount) ? 10 : Math.min(Math.max(parsedCount, min), max);

    // If in multi-project mode, we might need a different structure for saving
    // But for simplicity, we save the first project's settings or the current tab's
    return {
        count,
        type: typeSelect.value,
        tags: getSelectedTags()
    };
}

function saveCurrentPracticeSettings() {
    if (!currentPracticeSelection) {
        return;
    }

    const settings = getCurrentPracticeSettingsPayload();
    if (!settings) {
        return;
    }

    const settingsJson = JSON.stringify(settings);
    if (settingsJson === lastPersistedPracticeSettingsJson) {
        return;
    }

    fetch('/api/save_practice_settings', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: settingsJson
    })
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                throw new Error(data.message || '淇濆瓨缁冧範璁剧疆澶辫触');
            }
            setSavedPracticeSettings(data.practice_settings || settings);
        })
        .catch((error) => {
            console.error('Failed to save practice settings:', error);
        });
}

function restorePracticeSettings() {
    const countInput = document.getElementById('problem-count');
    const typeSelect = document.getElementById('problem-type');
    const tagCheckboxes = document.querySelectorAll('.tag-group input[type="checkbox"]');
    const savedSettings = savedPracticeSettings;

    if (savedSettings && countInput) {
        const min = parseInt(countInput.min || '1', 10);
        const max = parseInt(countInput.max || '500', 10);
        const savedCount = parseInt(savedSettings.count, 10);
        if (!Number.isNaN(savedCount) && savedCount >= min && savedCount <= max) {
            countInput.value = savedCount;
        }
    }

    if (savedSettings && typeSelect) {
        const availableValues = Array.from(typeSelect.options).map((option) => option.value);
        if (availableValues.includes(savedSettings.type)) {
            typeSelect.value = savedSettings.type;
        }
    }

    const savedTags = new Set((savedSettings && savedSettings.tags) || []);
    tagCheckboxes.forEach((checkbox) => {
        checkbox.checked = savedTags.has(checkbox.value);
    });

    updateTagOptions();
}

function attachPracticeSettingsListeners() {
    const countInput = document.getElementById('problem-count');
    const typeSelect = document.getElementById('problem-type');
    const tagCheckboxes = document.querySelectorAll('.tag-group input[type="checkbox"]');

    if (countInput) {
        countInput.addEventListener('change', saveCurrentPracticeSettings);
    }

    if (typeSelect) {
        typeSelect.addEventListener('change', saveCurrentPracticeSettings);
    }

    tagCheckboxes.forEach((checkbox) => {
        checkbox.addEventListener('change', saveCurrentPracticeSettings);
    });
}

function getSelectedTags() {
    const tags = [];
    const checkboxes = document.querySelectorAll('.tag-group input[type="checkbox"]:checked');
    checkboxes.forEach((checkbox) => {
        const parentGroup = checkbox.closest('.tag-group');
        if (parentGroup && parentGroup.style.display === 'none') {
            return;
        }
        tags.push(checkbox.value);
    });
    return tags;
}

function renderTypeOptions(typeOptions) {
    const select = document.getElementById('problem-type');
    if (!select) return;
    
    select.innerHTML = '';

    typeOptions.forEach((optionConfig) => {
        const option = document.createElement('option');
        option.value = optionConfig.value;
        option.textContent = optionConfig.label;
        select.appendChild(option);
    });

    // Auto-select the first specific type (usually skipping "全部" at index 0)
    if (select.options.length > 1) {
        select.selectedIndex = 1;
    } else if (select.options.length > 0) {
        select.selectedIndex = 0;
    }
}

function getTotalSettingsCount() {
    const projects = currentPracticeSelection ? (currentPracticeSelection.projects || []) : [];
    if (projects.length <= 1) {
        return parseInt(document.getElementById('problem-count').value || '10', 10);
    }
    
    // Sum up all counts in the map
    let total = 0;
    projects.forEach(p => {
        const settings = projectSettingsMap[p];
        total += (settings && settings.count !== undefined) ? settings.count : 10;
    });
    return total;
}

function updateGlobalTotalDisplay() {
    const projects = currentPracticeSelection ? (currentPracticeSelection.projects || []) : [];
    const container = document.getElementById('global-total-container');
    const valSpan = document.getElementById('global-total-val');
    
    if (projects.length > 1) {
        // We are in multi-project mode
        // Capture current input value into the map first to reflect real-time changes
        if (currentActiveTabProject) {
            const countInput = document.getElementById('problem-count');
            if (projectSettingsMap[currentActiveTabProject]) {
                projectSettingsMap[currentActiveTabProject].count = parseInt(countInput.value || '10', 10);
            }
        }
        
        const total = getTotalSettingsCount();
        valSpan.textContent = total;
        container.classList.remove('hidden');
    } else {
        container.classList.add('hidden');
    }
}

function renderTagGroups(tagGroups) {
    const container = document.getElementById('tag-groups-container');
    container.innerHTML = '';

    tagGroups.forEach((group) => {
        const groupElement = document.createElement('div');
        groupElement.className = 'tag-group';
        groupElement.dataset.visibleFor = JSON.stringify(group.visible_for || ['']);

        const title = document.createElement('h3');
        title.textContent = group.title;
        groupElement.appendChild(title);

        const optionGroups = group.option_groups || [{
            title: group.title,
            match: group.match || 'all',
            options: group.options || []
        }];

        optionGroups.forEach((optionGroup) => {
            if (!optionGroup.options || !optionGroup.options.length) {
                return;
            }

            const section = document.createElement('div');
            section.className = 'tag-option-group';

            const sectionTitle = document.createElement('div');
            sectionTitle.className = 'tag-option-group-title';
            sectionTitle.textContent = optionGroup.title;
            section.appendChild(sectionTitle);

            const grid = document.createElement('div');
            grid.className = 'checkbox-grid';

            (optionGroup.options || []).forEach((tagValue) => {
                const label = document.createElement('label');
                label.innerHTML = `<input type="checkbox" value="${tagValue}"> ${tagValue}`;
                grid.appendChild(label);
            });

            section.appendChild(grid);
            groupElement.appendChild(section);
        });

        container.appendChild(groupElement);
    });
}

function updateTagOptions() {
    const selectedType = document.getElementById('problem-type').value;
    const groups = document.querySelectorAll('.tag-group');

    groups.forEach((group) => {
        const visibleFor = JSON.parse(group.dataset.visibleFor || '[""]');
        group.style.display = visibleFor.includes(selectedType) ? 'block' : 'none';
    });
}

function renderAnswerInputs(answerMode) {
    const container = document.getElementById('answer-input-container');

    if (answerMode === 'quotient_remainder') {
        container.innerHTML = `
            <input type="number" id="answer-quotient" placeholder="请输入商">
            <input type="number" id="answer-remainder" placeholder="请输入余数">
            <button onclick="submitAnswer()" class="btn">提交</button>
        `;
        return;
    }

    container.innerHTML = `
        <input type="number" id="answer" placeholder="请输入答案">
        <button onclick="submitAnswer()" class="btn">提交</button>
    `;
}

function focusAnswerInput(answerMode) {
    if (answerMode === 'quotient_remainder') {
        document.getElementById('answer-quotient').focus();
    } else {
        document.getElementById('answer').focus();
    }
}

function collectAnswer(answerMode) {
    if (answerMode === 'quotient_remainder') {
        const quotient = document.getElementById('answer-quotient').value;
        const remainder = document.getElementById('answer-remainder').value;
        if (quotient === '' || remainder === '') {
            alert('请输入商和余数');
            return null;
        }
        const quotientValue = parseInt(quotient, 10);
        const remainderValue = parseInt(remainder, 10);
        return {
            user_answer: quotientValue * 100 + remainderValue,
            user_answer_display: `商 ${quotientValue} 余 ${remainderValue}`
        };
    }

    const answer = document.getElementById('answer').value;
    if (answer === '') {
        alert('请输入答案');
        return null;
    }

    return {
        user_answer: parseInt(answer, 10),
        user_answer_display: String(parseInt(answer, 10))
    };
}

function persistAnswerRecord(problem, payload) {
    const requestBody = {
        user_answer: payload.user_answer
    };

    if (problem.generated_locally) {
        requestBody.problem = {
            question: problem.question,
            num1: problem.num1,
            num2: problem.num2,
            answer: problem.answer,
            type: problem.type,
            tags: problem.tags
        };
    } else {
        requestBody.problem_id = problem.id;
    }

    fetch('/api/submit_answer', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(requestBody)
    })
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                throw new Error(data.message || '提交答案失败');
            }
        })
        .catch((error) => {
            console.error('Failed to persist answer record:', error);
        });
}

function attachAnswerKeyHandlers() {
    const singleInput = document.getElementById('answer');
    if (singleInput) {
        singleInput.addEventListener('keypress', function(event) {
            if (event.key === 'Enter') {
                submitAnswer();
            }
        });
    }

    const quotientInput = document.getElementById('answer-quotient');
    if (quotientInput) {
        quotientInput.addEventListener('keypress', function(event) {
            if (event.key === 'Enter') {
                const remainderInput = document.getElementById('answer-remainder');
                if (remainderInput) {
                    remainderInput.focus();
                }
            }
        });
    }

    const remainderInput = document.getElementById('answer-remainder');
    if (remainderInput) {
        remainderInput.addEventListener('keypress', function(event) {
            if (event.key === 'Enter') {
                submitAnswer();
            }
        });
    }
}

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function fillTemplate(templateText, values) {
    return templateText.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));
}

function buildMixedResultTag(answer) {
    if (answer <= 20) {
        return '结果小于等于20';
    }
    if (answer <= 50) {
        return '结果21到50';
    }
    return '结果大于50';
}

function buildDivisionTemplateProblem(template, scopeTags) {
    const divisor = randomInt(2, 9);
    const quotient = randomInt(2, 9);
    const remainder = randomInt(1, divisor - 1);
    const total = divisor * quotient + remainder;
    const answer = template.method === '进一法' ? quotient + 1 : quotient;

    return {
        question: fillTemplate(template.template, {total, divisor}),
        num1: total,
        num2: divisor,
        answer,
        answer_mode: 'integer',
        answer_display: String(answer),
        type: '有余数除法应用题',
        tags: [
            '应用题',
            '模板题',
            '有余数除法',
            template.method,
            template.scene_tag,
            template.context_tag,
            `模板:${template.template_name}`,
            ...scopeTags
        ].join(',')
    };
}

function buildMixedTemplateProblem(template, scopeTags) {
    const pattern = template.pattern;
    let question = '';
    let num1 = 0;
    let num2 = 0;
    let answer = 0;
    let orderTag = '';

    if (pattern === 'multiply_then_add') {
        const groups = randomInt(2, 8);
        const each = randomInt(2, 9);
        const extra = randomInt(1, 18);
        answer = groups * each + extra;
        num1 = groups;
        num2 = each;
        question = fillTemplate(template.template, {groups, each, extra});
        orderTag = '先乘后加';
    } else if (pattern === 'add_then_multiply') {
        const start = randomInt(8, 40);
        const added = randomInt(4, 30);
        const times = randomInt(2, 4);
        answer = (start + added) * times;
        num1 = start;
        num2 = added;
        question = fillTemplate(template.template, {start, added, times});
        orderTag = '先加后乘';
    } else if (pattern === 'multiply_then_subtract') {
        const groups = randomInt(2, 9);
        const each = randomInt(3, 9);
        const total = groups * each;
        const removed = randomInt(1, total - 1);
        answer = total - removed;
        num1 = groups;
        num2 = each;
        question = fillTemplate(template.template, {groups, each, removed});
        orderTag = '先乘后减';
    } else if (pattern === 'subtract_then_multiply') {
        const start = randomInt(30, 90);
        const removed = randomInt(4, start - 6);
        const times = randomInt(2, 4);
        answer = (start - removed) * times;
        num1 = start;
        num2 = removed;
        question = fillTemplate(template.template, {start, removed, times});
        orderTag = '先减后乘';
    } else if (pattern === 'divide_then_add') {
        const divisor = randomInt(2, 9);
        const quotient = randomInt(3, 12);
        const total = divisor * quotient;
        const extra = randomInt(1, 20);
        answer = quotient + extra;
        num1 = total;
        num2 = divisor;
        question = fillTemplate(template.template, {total, divisor, extra});
        orderTag = '先除后加';
    } else if (pattern === 'add_then_divide') {
        const divisor = randomInt(2, 9);
        const quotient = randomInt(3, 12);
        const total = divisor * quotient;
        const start = randomInt(1, total - 1);
        const added = total - start;
        answer = quotient;
        num1 = start;
        num2 = added;
        question = fillTemplate(template.template, {start, added, divisor});
        orderTag = '先加后除';
    } else if (pattern === 'divide_then_subtract') {
        const divisor = randomInt(2, 9);
        const quotient = randomInt(4, 14);
        const total = divisor * quotient;
        const removed_each = randomInt(1, quotient - 1);
        answer = quotient - removed_each;
        num1 = total;
        num2 = divisor;
        question = fillTemplate(template.template, {total, divisor, removed_each});
        orderTag = '先除后减';
    } else if (pattern === 'subtract_then_divide') {
        const divisor = randomInt(2, 9);
        const quotient = randomInt(2, 12);
        const remaining = divisor * quotient;
        const removed = randomInt(3, 25);
        const start = remaining + removed;
        answer = quotient;
        num1 = start;
        num2 = removed;
        question = fillTemplate(template.template, {start, removed, divisor});
        orderTag = '先减后除';
    } else {
        return null;
    }

    return {
        question,
        num1,
        num2,
        answer,
        answer_mode: 'integer',
        answer_display: String(answer),
        type: '两步混合运算应用题',
        tags: [
            '应用题',
            '模板题',
            '两步混合',
            orderTag,
            template.scene_tag,
            template.context_tag,
            buildMixedResultTag(answer),
            `模板:${template.template_name}`,
            ...scopeTags
        ].join(',')
    };
}

function generateTemplateProblems(payload) {
    const templates = payload.templates || [];
    const count = parseInt(payload.count || 10, 10);
    const scopeTags = payload.scope_tags || [];
    const generated = [];
    const seenQuestions = new Set();
    let attempts = 0;
    const maxAttempts = Math.max(count * 40, 200);

    while (generated.length < count && attempts < maxAttempts) {
        attempts++;
        const template = templates[randomInt(0, templates.length - 1)];
        let problem = null;

        if (template.method) {
            problem = buildDivisionTemplateProblem(template, scopeTags);
        } else {
            problem = buildMixedTemplateProblem(template, scopeTags);
        }

        if (!problem || seenQuestions.has(problem.question)) {
            continue;
        }

        seenQuestions.add(problem.question);
        problem.id = `tmp_${Date.now()}_${generated.length}_${randomInt(1000, 9999)}`;
        problem.generated_locally = true;
        generated.push(problem);
    }

    return generated;
}

function buildProblemsUrl(overrideCount) {
    const projects = currentPracticeSelection ? (currentPracticeSelection.projects || []) : [];
    const isMulti = projects.length > 1;
    
    // In multi-project mode, default to the sum of all counts
    const defaultCount = isMulti ? getTotalSettingsCount() : document.getElementById('problem-count').value;
    const count = overrideCount || defaultCount;
    
    // Base URL with a fallback count
    let url = `/api/get_problems?count=${count}`;

    if (isMulti) {
        // Save current tab before building URL
        saveCurrentUiToSettingsMap();
        
        const settingsJson = JSON.stringify(projectSettingsMap);
        url += `&project_settings=${encodeURIComponent(settingsJson)}`;
    } else {
        // Single project mode
        const typeSelect = document.getElementById('problem-type');
        const type = typeSelect ? typeSelect.value : '';
        const tags = getSelectedTags();
        if (type) {
            url += `&type=${encodeURIComponent(type)}`;
        }
        tags.forEach((tag) => {
            url += `&tags[]=${encodeURIComponent(tag)}`;
        });
    }

    return url;
}

function debugQuery() {
    const count = document.getElementById('problem-count').value;
    
    let url = `/api/debug_problems?count=${count}&`;

    const projects = currentPracticeSelection ? (currentPracticeSelection.projects || []) : [];
    if (projects.length > 1) {
        saveCurrentUiToSettingsMap();
        const settingsJson = JSON.stringify(projectSettingsMap);
        url += `project_settings=${encodeURIComponent(settingsJson)}`;
    } else {
        const type = document.getElementById('problem-type').value;
        const tags = getSelectedTags();
        if (type) {
            url += `type=${encodeURIComponent(type)}&`;
        }
        tags.forEach((tag) => {
            url += `tags[]=${encodeURIComponent(tag)}&`;
        });
    }

    fetch(url)
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                alert(data.message || '调试查询失败');
                return;
            }

            document.getElementById('debug-section').classList.remove('hidden');
            document.getElementById('debug-sql').textContent = data.sql;
            document.getElementById('debug-total').textContent = data.total;

            const tbody = document.getElementById('debug-table-body');
            tbody.innerHTML = '';
            data.problems.forEach((problem) => {
                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid #eee';
                tr.innerHTML = `
                    <td style="padding: 6px 8px;">${problem.id}</td>
                    <td style="padding: 6px 8px;">${problem.question}</td>
                    <td style="padding: 6px 8px;">${problem.answer_display}</td>
                    <td style="padding: 6px 8px;">${problem.type}</td>
                    <td style="padding: 6px 8px; font-size: 12px; color: #666;">${problem.tags}</td>
                `;
                tbody.appendChild(tr);
            });
        });
}

function startPractice() {
    saveCurrentPracticeSettings();

    fetch(buildProblemsUrl())
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                alert(data.message || '获取题目失败');
                return;
            }

            problems = data.problems || [];
            if (!problems.length) {
                alert('没有找到符合条件的题目，请调整筛选条件。');
                return;
            }
            currentIndex = 0;
            correctCount = 0;
            wrongCount = 0;
            wrongProblemRecords = [];

            document.getElementById('setup-section').classList.add('hidden');
            document.getElementById('practice-section').classList.remove('hidden');
            document.getElementById('total-count').textContent = problems.length;

            showProblem();
        });
}

async function exportPdf() {
    const groupsCount = parseInt(document.getElementById('print-groups').value || '1', 10);
    
    // In multi-project mode, the "per group" count is the sum of all project counts
    const problemCountPerGroup = getTotalSettingsCount();
    const totalRequired = groupsCount * problemCountPerGroup;
    
    // Fetch all problems in ONE request to ensure no duplicates across groups
    const problemsUrl = buildProblemsUrl(totalRequired);
    const allGroupsProblems = [];

    try {
        const res = await fetch(problemsUrl);
        const data = await res.json();
        
        if (!data.success) {
            throw new Error(data.message || '获取题目数据失败');
        }
        
        const allFetchedProblems = data.problems || [];
        if (!allFetchedProblems.length) {
            throw new Error('没有找到符合条件的题目，请重试。');
        }

        // Chunk problems into groups
        for (let i = 0; i < groupsCount; i++) {
            const group = allFetchedProblems.slice(i * problemCountPerGroup, (i + 1) * problemCountPerGroup);
            if (group.length > 0) {
                allGroupsProblems.push(group);
            }
        }
        
        if (allGroupsProblems.length < groupsCount) {
             console.warn('Fetched fewer problems than requested total, layout may be incomplete.');
        }
    } catch (err) {
        alert(err.message);
        return;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        alert('请允许弹出窗口后再导出 PDF');
        return;
    }

    // Dynamic sizing based on group count to fit everything on one A4 page
    // A4 printable area with 10mm margins ≈ 190mm × 277mm
    const g = allGroupsProblems.length;
    const maxProblemsInGroup = Math.max(...allGroupsProblems.map(gp => gp.length), 1);
    const rowsPerGroup = Math.ceil(maxProblemsInGroup / 5);

    // Scale factors: 1 group = baseline, more groups = compress
    const pageMargin = g <= 1 ? 15 : (g <= 2 ? 10 : 8);
    const headerFontSize = g <= 1 ? 20 : (g <= 2 ? 16 : 13);
    const headerMarginBottom = g <= 1 ? 10 : (g <= 2 ? 6 : (g <= 3 ? 1 : 1));
    const studentInfoFontSize = g <= 1 ? 13 : (g <= 2 ? 11 : 10);
    const studentInfoMarginBottom = g <= 1 ? 10 : (g <= 2 ? 6 : (g <= 3 ? 1 : 1));
    const studentInfoGap = g <= 1 ? 25 : (g <= 2 ? 15 : 10);
    const problemFontSize = g <= 1 ? 18 : (g <= 2 ? 16 : (g <= 3 ? 16 : 12));
    const problemPaddingV = g <= 1 ? 5 : (g <= 2 ? 3 : 0);
    const gridRowGap = g <= 1 ? 12 : (g <= 2 ? 10 : (g <= 3 ? 2 : 4));
    const gridColGap = g <= 1 ? 25 : (g <= 2 ? 15 : 5);
    const groupPaddingBottom = g <= 1 ? 12 : (g <= 2 ? 6 : 4);
    const groupMarginBottom = g <= 1 ? 15 : (g <= 2 ? 8 : (g <= 3 ? 3 : 2));
    const correctionPadding = g <= 1 ? 8 : (g <= 2 ? 5 : 4);
    const correctionFontSize = g <= 1 ? 13 : (g <= 2 ? 11 : 10);
    const correctionHeight = g <= 1 ? 30 : (g <= 2 ? 18 : (g <= 3 ? 85 : 55));
    const bodyLineHeight = g <= 1 ? 1.4 : (g <= 2 ? 1.25 : 1.0);

    let html = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <title>数学练习单</title>
        <style>
            @page {
                size: A4 portrait;
                margin: ${pageMargin}mm;
            }
            body {
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif, 'KaiTi', '楷体';
                margin: 0;
                padding: 0;
                color: #000;
                line-height: ${bodyLineHeight};
            }
            .page-container {
                width: 100%;
            }
            .group-section {
                border-bottom: 2px dashed #999;
                padding-bottom: ${groupPaddingBottom}px;
                margin-bottom: ${groupMarginBottom}px;
                position: relative;
            }
            .group-section:last-child {
                border-bottom: none;
                margin-bottom: 0;
            }
            .header {
                text-align: center;
                margin-bottom: ${headerMarginBottom}px;
            }
            .header h1 {
                font-size: ${headerFontSize}px;
                margin: 0 0 2px 0;
                letter-spacing: 1px;
            }
            .student-info {
                display: flex;
                justify-content: flex-end;
                gap: ${studentInfoGap}px;
                font-size: ${studentInfoFontSize}px;
                margin-bottom: ${studentInfoMarginBottom}px;
                padding-right: 5px;
            }
            .student-info span {
                min-width: 60px;
            }
            .problems-container {
                display: grid;
                grid-template-columns: repeat(5, 1fr);
                gap: ${gridRowGap}px ${gridColGap}px;
                width: 100%;
            }
            .problems-container.has-word {
                display: flex;
                flex-direction: column;
                gap: ${gridRowGap}px;
            }
            .problem {
                font-size: ${problemFontSize}px;
                padding: ${problemPaddingV}px 2px;
            }
            .problem.word-problem {
                line-height: 1.6;
                border-bottom: 1px solid #eee;
                padding: ${problemPaddingV + 3}px 0;
            }
            .problem-index {
                font-weight: bold;
                margin-right: 4px;
            }
            .answer-line {
                margin-top: 4px;
                font-size: ${Math.max(problemFontSize - 2, 9)}px;
                color: #333;
            }
            .correction-area {
                margin-top: ${correctionPadding}px;
                padding: ${correctionPadding}px;
                border: 1px solid #ccc;
                border-style: dotted;
                font-size: ${correctionFontSize}px;
                color: #666;
                border-radius: 3px;
            }
            .correction-title {
                font-weight: bold;
                margin-bottom: 1px;
                display: block;
            }
            .correction-lines {
                height: ${correctionHeight}px;
            }
            @media print {
                body { padding: 0; }
                .group-section { page-break-inside: avoid; }
            }
        </style>
    </head>
    <body>
        <div class="page-container">
    `;

    allGroupsProblems.forEach((groupProblems, groupIndex) => {
        const hasWordProblems = groupProblems.some((p) => isWordProblem(p));
        const layoutClass = hasWordProblems ? 'has-word' : '';

        html += `
            <div class="group-section">
                <div class="header">
                    <h1>数学智能练习单 (第 ${groupIndex + 1} 组)</h1>
                </div>
                <div class="student-info">
                    <span>姓名：________</span>
                    <span>班级：________</span>
                    <span>得分：________</span>
                </div>
                <div class="problems-container ${layoutClass}">
        `;

        groupProblems.forEach((problem, pIndex) => {
            const isWP = isWordProblem(problem);
            const printableQuestion = isWP
                ? problem.question
                : problem.question.replace(/[?？]/g, '');
            
            const wordProblemClass = isWP ? ' word-problem' : '';
            const answerLine = isWP ? '<div class="answer-line">答：________________________________</div>' : '';

            html += `
                <div class="problem${wordProblemClass}">
                    <span class="problem-index">${pIndex + 1}.</span>${printableQuestion}
                    ${answerLine}
                </div>
            `;
        });

        html += `
                </div>
                <div class="correction-area">
                    <span class="correction-title">订正栏：</span>
                    <div class="correction-lines"></div>
                </div>
            </div>
        `;
    });

    html += `
        </div>
        <script>
            window.onload = function() {
                setTimeout(() => {
                    window.print();
                    window.close();
                }, 500);
            };
        </script>
    </body>
    </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
}

function showProblem() {
    if (currentIndex >= problems.length) {
        showResults();
        return;
    }

    const problem = problems[currentIndex];
    document.getElementById('question').textContent = problem.question;
    updateProblemPresentation(problem);
    renderAnswerInputs(problem.answer_mode);
    attachAnswerKeyHandlers();
    focusAnswerInput(problem.answer_mode);
    document.getElementById('feedback').classList.add('hidden');

    document.getElementById('current-index').textContent = currentIndex + 1;
    document.getElementById('correct-count').textContent = correctCount;
    document.getElementById('wrong-count').textContent = wrongCount;

    updateProgress();
}

function submitAnswer() {
    if (isSubmittingAnswer) {
        return;
    }

    const problem = problems[currentIndex];
    const payload = collectAnswer(problem.answer_mode);
    if (!payload) {
        return;
    }

    isSubmittingAnswer = true;
    const isCorrect = payload.user_answer === problem.answer;
    const feedback = document.getElementById('feedback');
    feedback.classList.remove('hidden');

    if (isCorrect) {
        feedback.textContent = '回答正确';
        feedback.className = 'feedback correct';
        correctCount++;
    } else {
        feedback.textContent = `回答错误，正确答案是：${problem.answer_display}`;
        feedback.className = 'feedback wrong';
        wrongCount++;
        wrongProblemRecords.push({
            question: problem.question,
            wrong_answer: payload.user_answer_display,
            correct_answer: problem.answer_display
        });
    }

    persistAnswerRecord(problem, payload);

    setTimeout(() => {
        currentIndex++;
        isSubmittingAnswer = false;
        showProblem();
    }, 1000);
}

function updateProgress() {
    const progress = (currentIndex / problems.length) * 100;
    document.getElementById('progress-fill').style.width = `${progress}%`;
}

function showResults() {
    document.getElementById('practice-section').classList.add('hidden');
    document.getElementById('result-section').classList.remove('hidden');

    const total = correctCount + wrongCount;
    const accuracy = total > 0 ? (correctCount / total * 100).toFixed(1) : 0;

    document.getElementById('result-total').textContent = total;
    document.getElementById('result-correct').textContent = correctCount;
    document.getElementById('result-wrong').textContent = wrongCount;
    document.getElementById('result-accuracy').textContent = `${accuracy}%`;

    const wrongDetailSection = document.getElementById('wrong-detail-section');
    const wrongDetailList = document.getElementById('wrong-detail-list');
    wrongDetailList.innerHTML = '';

    if (!wrongProblemRecords.length) {
        wrongDetailSection.classList.add('hidden');
        return;
    }

    wrongProblemRecords.forEach((record, index) => {
        const item = document.createElement('div');
        item.className = 'wrong-detail-item';
        item.innerHTML = `
            <div class="wrong-detail-title">第 ${index + 1} 题</div>
            <div class="wrong-detail-question">${record.question}</div>
            <div class="wrong-detail-answer wrong">你的答案：${record.wrong_answer}</div>
            <div class="wrong-detail-answer correct">正确答案：${record.correct_answer}</div>
        `;
        wrongDetailList.appendChild(item);
    });

    wrongDetailSection.classList.remove('hidden');
}

function saveCurrentUiToSettingsMap() {
    if (!currentActiveTabProject) return;
    
    const typeSelect = document.getElementById('problem-type');
    const countInput = document.getElementById('problem-count');
    
    projectSettingsMap[currentActiveTabProject] = {
        type: typeSelect.value,
        count: parseInt(countInput.value || '10', 10),
        tags: getSelectedTags()
    };
    
    // Update tab UI if needed
    const tabBtn = document.querySelector(`.tab-btn[data-project="${currentActiveTabProject}"]`);
    if (tabBtn) {
        const settings = projectSettingsMap[currentActiveTabProject];
        const hasConfig = settings.tags.length > 0 || (settings.count !== 10 && settings.count !== undefined);
        tabBtn.classList.toggle('configured', hasConfig);
    }
}

function renderProjectTabs(projects) {
    const container = document.getElementById('project-tabs');
    if (!container) return;

    if (projects.length <= 1) {
        container.classList.add('hidden');
        return;
    }

    container.classList.remove('hidden');
    container.innerHTML = '';
    
    projects.forEach(projectName => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn';
        btn.setAttribute('data-project', projectName);
        btn.innerHTML = `<span class="status-dot"></span><span>${projectName}</span>`;
        btn.onclick = () => switchProjectTab(projectName);
        container.appendChild(btn);
    });
}

function switchProjectTab(projectName) {
    // Save current settings before switching
    saveCurrentUiToSettingsMap();

    currentActiveTabProject = projectName;
    
    // Update Tabs UI
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-project') === projectName);
    });

    // Load active config
    activeProjectConfig = projectConfigsMap[projectName] || {};
    
    // Render UI components
    renderTypeOptions(activeProjectConfig.type_options || [{value: '', label: '全部'}]);
    renderTagGroups(activeProjectConfig.tag_groups || []);

    // Restore settings from map
    const settings = projectSettingsMap[projectName] || {type: '', tags: [], count: 10};
    
    const countInput = document.getElementById('problem-count');
    if (countInput) {
        countInput.value = settings.count || 10;
    }

    const typeSelect = document.getElementById('problem-type');
    if (typeSelect) {
        // Automatically pick the first valid non-empty option if available
        if (typeSelect.options.length > 1) {
            typeSelect.value = settings.type || typeSelect.options[1].value;
        } else {
            typeSelect.value = settings.type || '';
        }
    }
    
    const tagCheckboxes = document.querySelectorAll('.tag-group input[type="checkbox"]');
    const projectTags = new Set(settings.tags || []);
    tagCheckboxes.forEach(cb => {
        cb.checked = projectTags.has(cb.value);
    });

    updateTagOptions();
    attachPracticeSettingsListeners();
    updateGlobalTotalDisplay();
}

function initializePracticePage() {
    fetch('/api/session_state')
        .then((res) => res.json())
        .then((data) => {
            if (!data.success || !data.logged_in) {
                location.href = '/';
                return;
            }

            const selection = data.selection || {};
            const projects = selection.projects || (selection.project ? [selection.project] : []);
            
            if (projects.length === 0) {
                alert('未选择任何项目');
                location.href = '/';
                return;
            }

            currentPracticeSelection = selection;
            setSavedPracticeSettings(data.practice_settings);

            document.getElementById('banner-subject').textContent = selection.subject || '未选择';
            document.getElementById('banner-grade').textContent = selection.grade || '未选择';
            document.getElementById('banner-project').textContent = projects.join(', ');

            const catalog = data.catalog || [];
            
            // Map projects to their configs
            projects.forEach(projName => {
                const entry = catalog.find(item => 
                    item.subject === selection.subject &&
                    item.grade === selection.grade &&
                    item.project === projName
                );
                if (entry) {
                    projectConfigsMap[projName] = entry.practice_config || {};
                    // Initialize settings if possible, or leave for default
                    projectSettingsMap[projName] = {type: '', tags: [], count: 10};
                }
            });

            if (projects.length === 1) {
                activeProjectConfig = projectConfigsMap[projects[0]];
                renderTypeOptions(activeProjectConfig.type_options || [{value: '', label: '全部'}]);
                renderTagGroups(activeProjectConfig.tag_groups || []);
                restorePracticeSettings();
                attachPracticeSettingsListeners();
            } else {
                // Multi-project Mode
                renderProjectTabs(projects);
                switchProjectTab(projects[0]);
            }
        });
}

document.addEventListener('DOMContentLoaded', function() {
    initializePracticePage();
});
