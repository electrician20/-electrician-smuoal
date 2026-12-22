// בדיקת MIME אמיתית לפי חתימת הקובץ (magic bytes) — לא סומכים על הסיומת או על הדפדפן
const SIGNATURES = [
  { mime: 'application/pdf', ext: '.pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/png', ext: '.png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: '.jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', ext: '.gif', test: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')) },
  { mime: 'image/webp', ext: '.webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  { mime: 'application/zip', ext: '.zip', test: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 },
  { mime: 'application/x-ole-storage', ext: '.doc', test: (b) => b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) },
];

const OFFICE_BY_EXT = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.xls': 'application/vnd.ms-excel',
};

/** מחזיר { mime, ext } או null אם סוג הקובץ אינו מותר */
function detectFileType(buffer, originalName = '') {
  const lowerExt = (originalName.match(/\.[a-z0-9]+$/i)?.[0] || '').toLowerCase();
  for (const s of SIGNATURES) {
    if (!s.test(buffer)) continue;
    if (s.mime === 'application/zip') {
      if (['.docx', '.xlsx', '.pptx'].includes(lowerExt)) return { mime: OFFICE_BY_EXT[lowerExt], ext: lowerExt };
      return { mime: s.mime, ext: '.zip' };
    }
    if (s.mime === 'application/x-ole-storage') {
      if (lowerExt === '.doc' || lowerExt === '.xls') return { mime: OFFICE_BY_EXT[lowerExt], ext: lowerExt };
      return null;
    }
    return { mime: s.mime, ext: s.ext };
  }
  return null;
}

module.exports = { detectFileType };
