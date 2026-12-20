import crypto from 'crypto';
import { getSupabaseAdminClient } from './supabase-admin.ts';

export type StorageBucket =
  | 'cooperative-logos'
  | 'cooperative-documents'
  | 'product-images'
  | 'store-banners'
  | 'b2b-chat-attachments';

const ATTACHMENT_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

export async function uploadBase64ToSupabaseStorage(params: {
  dataUrl: string;
  bucket: StorageBucket;
  folder: string;
  allowPdf?: boolean;
  allowDocuments?: boolean;
}): Promise<{ url: string; size: number; mime: string }> {
  const sb = getSupabaseAdminClient();
  if (!sb) {
    throw new Error('Supabase Storage कन्फिगर गरिएको छैन।');
  }

  const dataMatch = params.dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!dataMatch) {
    throw new Error('अमान्य फाइल डेटा ढाँचा।');
  }

  const mime = dataMatch[1].toLowerCase();
  const isImage = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mime);
  const isPdf = mime === 'application/pdf';
  const isDoc = Boolean(ATTACHMENT_MIME_EXT[mime]);

  if (params.allowDocuments) {
    if (!isDoc) {
      throw new Error('अमान्य फाइल ढाँचा (PNG/JPG/WEBP/PDF/DOC/XLS/TXT/CSV मात्र)।');
    }
  } else if (params.allowPdf) {
    if (!isImage && !isPdf) {
      throw new Error('अमान्य फाइल ढाँचा (PNG/JPG/WEBP/PDF मात्र)।');
    }
  } else if (!isImage) {
    throw new Error('अमान्य छवि ढाँचा (PNG/JPG/WEBP मात्र)।');
  }

  const buffer = Buffer.from(dataMatch[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('फाइल साइज ५ MB भन्दा कम हुनुपर्छ।');
  }

  const ext = ATTACHMENT_MIME_EXT[mime] || mime.split('/')[1] || 'bin';
  const safeFolder = params.folder.replace(/[^a-zA-Z0-9_-]/g, '');
  const objectPath = `${safeFolder}/${crypto.randomUUID()}.${ext}`;

  const { error } = await sb.storage.from(params.bucket).upload(objectPath, buffer, {
    contentType: mime,
    upsert: false,
  });

  if (error) {
    throw new Error(`Supabase Storage अपलोड त्रुटि: ${error.message}`);
  }

  if (params.bucket === 'cooperative-documents' || params.bucket === 'b2b-chat-attachments') {
    return {
      url: `storage://${params.bucket}/${objectPath}`,
      size: buffer.length,
      mime,
    };
  }

  const { data } = sb.storage.from(params.bucket).getPublicUrl(objectPath);
  return {
    url: data.publicUrl,
    size: buffer.length,
    mime,
  };
}

export async function resolveDocumentAccessUrl(fileUrl: string): Promise<string> {
  if (!fileUrl.startsWith('storage://')) {
    return fileUrl;
  }
  const sb = getSupabaseAdminClient();
  if (!sb) return fileUrl;

  const rest = fileUrl.slice('storage://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return fileUrl;

  const bucket = rest.slice(0, slashIdx);
  const objectPath = rest.slice(slashIdx + 1);
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(objectPath, 3600);
  if (error || !data?.signedUrl) {
    return fileUrl;
  }
  return data.signedUrl;
}
