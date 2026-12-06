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
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return false;
  const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
  const baseName = safeName || 'export.csv';
  const csvName = baseName.toLowerCase().endsWith('.csv') ? baseName : `${baseName}.csv`;
  const file = new File(Paths.cache, `${Date.now()}-${csvName}`);
  await file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    dialogTitle: fileName,
  });
  return true;
}
