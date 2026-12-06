import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Alert, Platform } from 'react-native';

/** يولّد PDF من HTML ويشاركه — يعيد true عند نجاح المشاركة */
export async function sharePdf(html: string, fileName: string): Promise<boolean> {
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert(fileName, uri);
    return false;
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  return true;
}

/** يحفظ CSV في ذاكرة التطبيق المؤقتة ثم يشاركه كملف محلي */
export async function shareCsv(csv: string, fileName: string): Promise<boolean> {
  return shareTextFile(csv, fileName, 'text/csv');
}

/**
 * يكتب نصاً في ملف مؤقت ويشاركه عبر نافذة مشاركة النظام.
 * يُستخدم للنسخ الاحتياطية (‎.json) وللتصدير النصي عموماً — بلا رفع لأي خادم.
 */
export async function shareTextFile(
  text: string,
  fileName: string,
  mimeType = 'application/json'
): Promise<boolean> {
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return false;
  const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
  const baseName = safeName || 'export.json';
  const hasExt = /\.[A-Za-z0-9]{2,5}$/.test(baseName);
  const finalName = hasExt ? baseName : `${baseName}.json`;
  const file = new File(Paths.cache, `${Date.now()}-${finalName}`);
  await file.write(text);
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: fileName,
  });
  return true;
}

/** نسخة احتياطية بصيغة JSON — اسم الملف يحمل التاريخ لتمييز النسخ */
export async function shareBackupJson(payload: string, dateStamp: string): Promise<boolean> {
  return shareTextFile(payload, `mahfazati-backup-${dateStamp}.json`, 'application/json');
}
