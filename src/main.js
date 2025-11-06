const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const { ExifTool } = require('exiftool-vendored');

let mainWindow;
const exiftool = new ExifTool({ taskTimeoutMillis: 5000 });

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  createWindow();

  // 预热 exiftool，避免首次使用时卡顿
  try {
    await exiftool.version();
  } catch (error) {
    // 预热失败不影响使用
  }

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

app.on('quit', async () => {
  await exiftool.end();
});

// IPC Handlers

// 选择源文件夹
ipcMain.handle('select-source-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  return result.canceled ? null : result.filePaths[0];
});

// 选择输出文件夹
ipcMain.handle('select-output-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });

  if (result.canceled) {
    return { success: false, path: null };
  }

  const selectedPath = result.filePaths[0];

  // 检查文件夹是否为空（忽略隐藏文件）
  try {
    const files = await fs.readdir(selectedPath);
    // 过滤掉隐藏文件（以.开头的文件）
    const visibleFiles = files.filter(file => !file.startsWith('.'));

    if (visibleFiles.length > 0) {
      return {
        success: false,
        path: null,
        error: '目标文件夹不为空！\n\n为避免文件混乱，请选择一个空文件夹或新建一个文件夹。'
      };
    }
    return { success: true, path: selectedPath };
  } catch (error) {
    return {
      success: false,
      path: null,
      error: '无法读取文件夹：' + error.message
    };
  }
});

// 扫描文件夹
ipcMain.handle('scan-folder', async (event, folderPath) => {
  try {
    const files = await getAllFiles(folderPath);
    return { success: true, files };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 整理文件
ipcMain.handle('organize-files', async (event, { sourcePath, outputPath, sortMode, dateMode }) => {
  try {
    // 检查输出文件夹是否为空（忽略隐藏文件）
    try {
      const outputFiles = await fs.readdir(outputPath);
      // 过滤掉隐藏文件（以.开头的文件）
      const visibleFiles = outputFiles.filter(file => !file.startsWith('.'));

      if (visibleFiles.length > 0) {
        return {
          success: false,
          error: '目标文件夹不为空！\n\n为避免文件混乱，请选择一个空文件夹或新建一个文件夹。'
        };
      }
    } catch (error) {
      return {
        success: false,
        error: '无法读取输出文件夹：' + error.message
      };
    }

    const files = await getAllFiles(sourcePath);
    const results = {
      processed: 0,
      copied: 0,
      skipped: 0,
      nonMediaFiles: [],
      noExifFiles: [],
      fallbackFiles: [],
      errors: []
    };

    for (const file of files) {
      try {
        event.sender.send('organize-progress', {
          current: results.processed + 1,
          total: files.length,
          file: path.basename(file)
        });

        const fileInfo = await processFile(file, outputPath, sortMode, dateMode);

        if (fileInfo.copied) {
          results.copied++;
          if (!fileInfo.isMedia) {
            results.nonMediaFiles.push({
              fileName: path.basename(file),
              originalPath: file,
              targetPath: fileInfo.targetPath,
              fileType: path.extname(file),
              date: fileInfo.date,
              reason: '非媒体文件',
              dateSource: fileInfo.dateSource
            });
          } else if (fileInfo.dateSource === 'file-ctime') {
            // 媒体文件但使用了文件创建时间
            results.fallbackFiles.push({
              fileName: path.basename(file),
              originalPath: file,
              targetPath: fileInfo.targetPath,
              fileType: path.extname(file),
              date: fileInfo.date,
              reason: '使用文件创建时间',
              dateSource: fileInfo.dateSource
            });
          }
        } else if (fileInfo.noExif) {
          results.skipped++;
          results.noExifFiles.push({
            fileName: path.basename(file),
            originalPath: file,
            fileType: path.extname(file),
            reason: '无EXIF日期信息'
          });
        } else {
          results.skipped++;
        }

        results.processed++;
      } catch (error) {
        results.errors.push({
          file: file,
          error: error.message
        });
      }
    }

    return { success: true, results };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 辅助函数

// 递归获取所有文件
async function getAllFiles(dirPath, arrayOfFiles = []) {
  const files = await fs.readdir(dirPath, { withFileTypes: true });

  for (const file of files) {
    // 跳过所有隐藏文件和文件夹（以.开头）
    if (file.name.startsWith('.')) {
      continue;
    }

    const fullPath = path.join(dirPath, file.name);

    if (file.isDirectory()) {
      arrayOfFiles = await getAllFiles(fullPath, arrayOfFiles);
    } else {
      arrayOfFiles.push(fullPath);
    }
  }

  return arrayOfFiles;
}

// 判断是否为媒体文件
function isMediaFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const imageExts = [
    '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.tif', '.webp', '.heic', '.heif',
    '.raw', '.cr2', '.nef', '.arw', '.dng'  // RAW格式
  ];
  const videoExts = [
    '.mp4', '.mov', '.avi', '.mkv', '.wmv', '.flv', '.webm', '.m4v', '.3gp',
    '.mts', '.m2ts'  // 高清摄像机格式
  ];

  return imageExts.includes(ext) || videoExts.includes(ext);
}

// 处理单个文件
async function processFile(filePath, outputPath, sortMode, dateMode) {
  const isMedia = isMediaFile(filePath);
  let dateInfo = null;
  let dateSource = null; // 'exif' 或 'file-ctime'

  try {
    // 尝试读取 EXIF 数据
    const metadata = await exiftool.read(filePath);

    // 优先使用拍摄日期
    const date = metadata.DateTimeOriginal ||
                 metadata.CreateDate ||
                 metadata.MediaCreateDate ||
                 metadata.ModifyDate;

    if (date) {
      dateInfo = new Date(date);
      dateSource = 'exif';
    }
  } catch (error) {
    // 无法读取 EXIF
  }

  // 如果没有 EXIF 日期
  if (!dateInfo) {
    if (dateMode === 'exif-only') {
      // 仅EXIF模式：跳过该文件
      return { copied: false, noExif: true };
    } else if (dateMode === 'exif-fallback') {
      // EXIF+回退模式：使用文件创建时间
      try {
        const stats = await fs.stat(filePath);
        dateInfo = stats.birthtime; // 文件创建时间
        dateSource = 'file-ctime';
      } catch (error) {
        // 连文件时间都读不到，跳过
        return { copied: false, noExif: true };
      }
    }
  }

  // 生成目标路径
  const year = dateInfo.getFullYear();
  const month = dateInfo.getMonth() + 1;
  const day = dateInfo.getDate();

  let targetDir;
  if (sortMode === 'year-month') {
    // 按年月排序: 2024年/10月/
    targetDir = path.join(outputPath, `${year}年`, `${month}月`);
  } else {
    // 按年月日排序: 2024年/10月/11日/
    targetDir = path.join(outputPath, `${year}年`, `${month}月`, `${day}日`);
  }

  // 创建目标目录
  await fs.mkdir(targetDir, { recursive: true });

  // 复制文件
  const fileName = path.basename(filePath);
  let targetPath = path.join(targetDir, fileName);

  // 处理文件名冲突
  let counter = 1;
  while (await fileExists(targetPath)) {
    const ext = path.extname(fileName);
    const baseName = path.basename(fileName, ext);
    targetPath = path.join(targetDir, `${baseName}_${counter}${ext}`);
    counter++;
  }

  // 复制文件
  await fs.copyFile(filePath, targetPath);

  return {
    copied: true,
    isMedia,
    targetPath,
    date: dateInfo.toISOString(),
    dateSource,
    noExif: false
  };
}

// 检查文件是否存在
async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
