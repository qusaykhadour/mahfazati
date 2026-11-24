import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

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

/** يشارك CSV نصياً عبر المشاركة العامة */
export async function shareCsv(csv: string, fileName: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync('data:text/csv;charset=utf-8,' + encodeURIComponent(csv), {
    mimeType: 'text/csv',
    dialogTitle: fileName,
  });
  return true;
}
