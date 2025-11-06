// DOM 元素
const sourcePathInput = document.getElementById('sourcePath');
const outputPathInput = document.getElementById('outputPath');
const selectSourceBtn = document.getElementById('selectSourceBtn');
const selectOutputBtn = document.getElementById('selectOutputBtn');
const startBtn = document.getElementById('startBtn');
const progressSection = document.getElementById('progressSection');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const resultsSection = document.getElementById('resultsSection');
const nonMediaSection = document.getElementById('nonMediaSection');
const noExifSection = document.getElementById('noExifSection');
const fallbackSection = document.getElementById('fallbackSection');
const errorSection = document.getElementById('errorSection');

// 统计元素
const processedCountEl = document.getElementById('processedCount');
const copiedCountEl = document.getElementById('copiedCount');
const skippedCountEl = document.getElementById('skippedCount');
const nonMediaCountEl = document.getElementById('nonMediaCount');
const nonMediaTableBody = document.getElementById('nonMediaTableBody');
const noExifTableBody = document.getElementById('noExifTableBody');
const fallbackTableBody = document.getElementById('fallbackTableBody');
const errorList = document.getElementById('errorList');

// 状态
let sourcePath = '';
let outputPath = '';
let isProcessing = false;

// 选择源文件夹
selectSourceBtn.addEventListener('click', async () => {
  const path = await window.electronAPI.selectSourceFolder();
  if (path) {
    sourcePath = path;
    sourcePathInput.value = path;
    updateStartButtonState();
  }
});

// 选择输出文件夹
selectOutputBtn.addEventListener('click', async () => {
  const result = await window.electronAPI.selectOutputFolder();

  if (result.success) {
    outputPath = result.path;
    outputPathInput.value = result.path;
    updateStartButtonState();
  } else if (result.error) {
    alert(result.error);
    outputPath = '';
    outputPathInput.value = '';
    updateStartButtonState();
  }
});

// 更新开始按钮状态
function updateStartButtonState() {
  startBtn.disabled = !sourcePath || !outputPath || isProcessing;
}

// 获取选中的排序模式
function getSortMode() {
  const selected = document.querySelector('input[name="sortMode"]:checked');
  return selected ? selected.value : 'year-month';
}

// 获取选中的日期模式
function getDateMode() {
  const selected = document.querySelector('input[name="dateMode"]:checked');
  return selected ? selected.value : 'exif-only';
}

// 开始整理
startBtn.addEventListener('click', async () => {
  if (!sourcePath || !outputPath || isProcessing) return;

  // 重置 UI
  resetUI();

  isProcessing = true;
  updateStartButtonState();

  // 显示进度区域
  progressSection.style.display = 'block';
  progressText.textContent = '正在扫描文件...';

  try {
    const sortMode = getSortMode();
    const dateMode = getDateMode();

    // 调用主进程进行整理
    const result = await window.electronAPI.organizeFiles({
      sourcePath,
      outputPath,
      sortMode,
      dateMode
    });

    if (result.success) {
      displayResults(result.results);
    } else {
      alert('整理失败：' + result.error);
    }
  } catch (error) {
    alert('发生错误：' + error.message);
  } finally {
    isProcessing = false;
    updateStartButtonState();
  }
});

// 监听进度更新
window.electronAPI.onOrganizeProgress((data) => {
  const percent = Math.round((data.current / data.total) * 100);
  progressFill.style.width = percent + '%';
  progressText.textContent = `正在处理: ${data.file} (${data.current}/${data.total})`;
});

// 显示结果
function displayResults(results) {
  // 隐藏进度，显示结果
  progressSection.style.display = 'none';
  resultsSection.style.display = 'block';

  // 更新统计
  processedCountEl.textContent = results.processed;
  copiedCountEl.textContent = results.copied;
  skippedCountEl.textContent = results.skipped;
  nonMediaCountEl.textContent = results.nonMediaFiles.length;

  // 显示非媒体文件列表
  if (results.nonMediaFiles.length > 0) {
    nonMediaSection.style.display = 'block';
    displayNonMediaFiles(results.nonMediaFiles);
  }

  // 显示使用文件创建时间的文件列表
  if (results.fallbackFiles && results.fallbackFiles.length > 0) {
    fallbackSection.style.display = 'block';
    displayFallbackFiles(results.fallbackFiles);
  }

  // 显示无EXIF文件列表
  if (results.noExifFiles && results.noExifFiles.length > 0) {
    noExifSection.style.display = 'block';
    displayNoExifFiles(results.noExifFiles);
  }

  // 显示错误列表
  if (results.errors && results.errors.length > 0) {
    errorSection.style.display = 'block';
    displayErrors(results.errors);
  }
}

// 显示非媒体文件表格
function displayNonMediaFiles(files) {
  nonMediaTableBody.innerHTML = '';

  files.forEach(file => {
    const row = document.createElement('tr');

    const dateObj = new Date(file.date);
    const dateStr = dateObj.toLocaleDateString('zh-CN');

    row.innerHTML = `
      <td title="${file.fileName}">${truncateText(file.fileName, 30)}</td>
      <td>${file.fileType}</td>
      <td>${dateStr}</td>
      <td title="${file.originalPath}">${truncateText(file.originalPath, 40)}</td>
      <td title="${file.targetPath}">${truncateText(file.targetPath, 40)}</td>
      <td>${file.reason}</td>
    `;

    nonMediaTableBody.appendChild(row);
  });
}

// 显示无EXIF文件表格
function displayNoExifFiles(files) {
  noExifTableBody.innerHTML = '';

  files.forEach(file => {
    const row = document.createElement('tr');

    row.innerHTML = `
      <td title="${file.fileName}">${truncateText(file.fileName, 30)}</td>
      <td>${file.fileType}</td>
      <td title="${file.originalPath}">${truncateText(file.originalPath, 50)}</td>
      <td>${file.reason}</td>
    `;

    noExifTableBody.appendChild(row);
  });
}

// 显示使用文件创建时间的文件表格
function displayFallbackFiles(files) {
  fallbackTableBody.innerHTML = '';

  files.forEach(file => {
    const row = document.createElement('tr');

    const dateObj = new Date(file.date);
    const dateStr = dateObj.toLocaleDateString('zh-CN');

    row.innerHTML = `
      <td title="${file.fileName}">${truncateText(file.fileName, 30)}</td>
      <td>${file.fileType}</td>
      <td>${dateStr}</td>
      <td title="${file.originalPath}">${truncateText(file.originalPath, 40)}</td>
      <td title="${file.targetPath}">${truncateText(file.targetPath, 40)}</td>
      <td>${file.reason}</td>
    `;

    fallbackTableBody.appendChild(row);
  });
}

// 显示错误列表
function displayErrors(errors) {
  errorList.innerHTML = '';

  errors.forEach(error => {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-item';
    errorDiv.innerHTML = `
      <strong>文件: ${error.file}</strong>
      <span>${error.error}</span>
    `;
    errorList.appendChild(errorDiv);
  });
}

// 截断文本
function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
}

// 重置 UI
function resetUI() {
  progressSection.style.display = 'none';
  resultsSection.style.display = 'none';
  nonMediaSection.style.display = 'none';
  noExifSection.style.display = 'none';
  fallbackSection.style.display = 'none';
  errorSection.style.display = 'none';
  progressFill.style.width = '0%';
  progressText.textContent = '准备中...';
  nonMediaTableBody.innerHTML = '';
  noExifTableBody.innerHTML = '';
  fallbackTableBody.innerHTML = '';
  errorList.innerHTML = '';
}
