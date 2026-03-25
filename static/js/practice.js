let problems = [];
let currentIndex = 0;
let correctCount = 0;
let wrongCount = 0;
let activeProjectConfig = null;
let currentPracticeSelection = null;
let savedPracticeSettings = null;
let lastPersistedPracticeSettingsJson = null;
let isSubmittingAnswer = false;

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
    const max = parseInt(countInput.max || '50', 10);
    const parsedCount = parseInt(countInput.value, 10);
    const count = Number.isNaN(parsedCount) ? 10 : Math.min(Math.max(parsedCount, min), max);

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
        const max = parseInt(countInput.max || '50', 10);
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
    select.innerHTML = '';

    typeOptions.forEach((optionConfig) => {
        const option = document.createElement('option');
        option.value = optionConfig.value;
        option.textContent = optionConfig.label;
        select.appendChild(option);
    });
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
        return {
            user_answer: parseInt(quotient, 10) * 100 + parseInt(remainder, 10)
        };
    }

    const answer = document.getElementById('answer').value;
    if (answer === '') {
        alert('请输入答案');
        return null;
    }

    return {
        user_answer: parseInt(answer, 10)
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

function buildProblemsUrl() {
    const count = document.getElementById('problem-count').value;
    const type = document.getElementById('problem-type').value;
    const tags = getSelectedTags();

    let url = `/api/get_problems?count=${count}`;
    if (type) {
        url += `&type=${encodeURIComponent(type)}`;
    }
    tags.forEach((tag) => {
        url += `&tags[]=${encodeURIComponent(tag)}`;
    });
    return url;
}

function debugQuery() {
    const type = document.getElementById('problem-type').value;
    const tags = getSelectedTags();

    let url = '/api/debug_problems?';
    if (type) {
        url += `type=${encodeURIComponent(type)}&`;
    }
    tags.forEach((tag) => {
        url += `tags[]=${encodeURIComponent(tag)}&`;
    });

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

            problems = data.template_mode ? generateTemplateProblems(data) : (data.problems || []);
            if (!problems.length) {
                alert('没有找到符合条件的题目，请调整筛选条件。');
                return;
            }
            currentIndex = 0;
            correctCount = 0;
            wrongCount = 0;

            document.getElementById('setup-section').classList.add('hidden');
            document.getElementById('practice-section').classList.remove('hidden');
            document.getElementById('total-count').textContent = problems.length;

            showProblem();
        });
}

function exportPdf() {
    fetch(buildProblemsUrl())
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                alert(data.message || '获取题目失败');
                return;
            }

            const exportProblems = data.template_mode ? generateTemplateProblems(data) : (data.problems || []);
            if (!exportProblems.length) {
                alert('没有找到符合条件的题目，请调整筛选条件。');
                return;
            }

            const printWindow = window.open('', '_blank');
            if (!printWindow) {
                alert('请允许弹出窗口后再导出 PDF');
                return;
            }

            const hasWordProblems = exportProblems.some((problem) => isWordProblem(problem));
            const layoutClass = hasWordProblems ? 'list' : 'grid';

            let html = `
            <!DOCTYPE html>
            <html lang="zh-CN">
            <head>
                <meta charset="UTF-8">
                <title>数学练习单</title>
                <style>
                    body {
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif, 'KaiTi';
                        margin: 0;
                        padding: 20px;
                        color: #000;
                    }
                    .header {
                        text-align: center;
                        margin-bottom: 30px;
                    }
                    .header h1 {
                        font-size: 24px;
                        margin: 0 0 10px 0;
                    }
                    .student-info {
                        display: flex;
                        justify-content: flex-end;
                        gap: 20px;
                        font-size: 16px;
                        margin-bottom: 20px;
                    }
                    .student-info span {
                        min-width: 120px;
                    }
                    .grid {
                        display: grid;
                        grid-template-columns: repeat(5, 1fr);
                        gap: 30px 40px;
                        width: 100%;
                    }
                    .list {
                        display: flex;
                        flex-direction: column;
                        gap: 18px;
                    }
                    .problem {
                        font-size: 18px;
                        padding: 10px 5px;
                        white-space: nowrap;
                    }
                    .problem.word-problem {
                        white-space: normal;
                        line-height: 1.7;
                        padding: 14px 0;
                        border-bottom: 1px solid #ddd;
                    }
                    .problem-index {
                        font-weight: bold;
                        margin-right: 8px;
                    }
                    .answer-line {
                        margin-top: 10px;
                        font-size: 16px;
                    }
                    @media print {
                        @page {
                            margin: 1.5cm;
                            size: A4 portrait;
                        }
                        body {
                            padding: 0;
                        }
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1>数学练习单</h1>
                </div>
                <div class="student-info">
                    <span>姓名：________</span>
                    <span>班级：________</span>
                    <span>得分：________</span>
                </div>
                <div class="${layoutClass}">
            `;

            exportProblems.forEach((problem, index) => {
                const printableQuestion = hasWordProblems
                    ? problem.question
                    : problem.question.replace(/[?？]/g, '___');
                const wordProblemClass = hasWordProblems ? ' word-problem' : '';
                const answerLine = hasWordProblems ? '<div class="answer-line">答：________________</div>' : '';
                html += `
                    <div class="problem${wordProblemClass}">
                        <span class="problem-index">${index + 1}.</span>${printableQuestion}
                        ${answerLine}
                    </div>
                `;
            });

            html += `
                </div>
                <script>
                    window.onload = function() {
                        setTimeout(() => {
                            window.print();
                        }, 500);
                    };
                </script>
            </body>
            </html>
            `;

            printWindow.document.open();
            printWindow.document.write(html);
            printWindow.document.close();
        });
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
            const catalog = data.catalog || [];
            const projectEntry = catalog.find((item) => (
                item.subject === selection.subject &&
                item.grade === selection.grade &&
                item.project === selection.project
            ));

            if (!projectEntry) {
                alert('当前项目配置不存在');
                location.href = '/';
                return;
            }

            activeProjectConfig = projectEntry.practice_config;
            currentPracticeSelection = selection;
            setSavedPracticeSettings(data.practice_settings);

            document.getElementById('banner-subject').textContent = selection.subject || '未选择';
            document.getElementById('banner-grade').textContent = selection.grade || '未选择';
            document.getElementById('banner-project').textContent = selection.project || '未选择';

            renderTypeOptions(activeProjectConfig.type_options || [{value: '', label: '全部'}]);
            renderTagGroups(activeProjectConfig.tag_groups || []);
            restorePracticeSettings();
            attachPracticeSettingsListeners();
        });
}

document.addEventListener('DOMContentLoaded', function() {
    initializePracticePage();
});
