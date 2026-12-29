import type { DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { UploadFile } from '@/lib/api/endpoints';

/** The server refuses larger files. */
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
/** Long side of an uploaded photo: a document photographed at this size is still easy to read. */
const MAX_EDGE = 2000;
/** Photos up to this size are sent as they are. */
const SMALL_BYTES = 500 * 1024;

export type Attachment = UploadFile & { size: number };

const sizeOf = (uri: string) => new File(uri).size ?? 0;

/**
 * A picked photo or PDF, ready to send. Phone photos are 3 to 10 MB: too large for the server and slow on mobile data. They
 * are made smaller and saved as JPEG, which also covers HEIC photos the server cannot read. PDFs stay as they are.
 */
export async function prepareAttachment(asset: DocumentPickerAsset): Promise<Attachment> {
  const size = asset.size ?? sizeOf(asset.uri);
  const type = asset.mimeType ?? (/\.pdf$/i.test(asset.name) ? 'application/pdf' : 'image/*');
  if (type === 'application/pdf') return { uri: asset.uri, name: asset.name, type, size };
  const sendable = type === 'image/jpeg' || type === 'image/png';
  if (sendable && size <= SMALL_BYTES) return { uri: asset.uri, name: asset.name, type, size };
  try {
    const context = ImageManipulator.manipulate(asset.uri);
    let image = await context.renderAsync();
    if (Math.max(image.width, image.height) > MAX_EDGE) {
      image = await context.resize(image.width >= image.height ? { width: MAX_EDGE } : { height: MAX_EDGE }).renderAsync();
    }
    const { uri } = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    return { uri, name: `${asset.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg`, type: 'image/jpeg', size: sizeOf(uri) };
  } catch (err) {
    // Not enough memory for a very large photo: it may still be small enough to send.
    if (sendable) return { uri: asset.uri, name: asset.name, type, size };
    throw err;
  }
}
