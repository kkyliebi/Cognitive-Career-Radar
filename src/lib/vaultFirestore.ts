import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { ApplicationRecord, PipelineStatus } from '../types';
import { db, OperationType, handleFirestoreError } from './firebase';

const ALLOWED_CATEGORIES = new Set(['application', 'target', 'outreach']);
const ALLOWED_STATUSES = new Set([
  'Applied',
  'Rejected',
  'Target — No Route',
  'Outreach Sent',
  'Auto-confirmation received',
  'Interviewing',
  'In Dialogue',
  'Offer',
  'Draft',
]);
const ALLOWED_PIPELINE_STATUSES = new Set<PipelineStatus>([
  'discovered',
  'saved',
  'outreach_prepared',
  'contacted',
  'interviewing',
  'archived',
  'dismissed',
]);

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : val == null ? fallback : String(val);
  return str.slice(0, maxLen);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned || `REC-${Date.now()}`;
}

export function buildVaultRecordPayload(
  record: ApplicationRecord,
  ownerUid: string,
  includeCreateMeta: boolean
): Record<string, unknown> {
  const safeCategory = ALLOWED_CATEGORIES.has(record.category) ? record.category : 'application';
  const safeStatus = ALLOWED_STATUSES.has(record.status) ? record.status : 'Applied';
  const company = clampString(record.company, 200).trim() || 'Untitled Studio';

  const payload: Record<string, unknown> = {
    category: safeCategory,
    date: clampString(record.date, 64, new Date().toISOString().split('T')[0]),
    company,
    position: clampString(record.position, 300),
    applicationLink: clampString(record.applicationLink, 1000),
    applicationChannels: clampString(record.applicationChannels, 120, 'Website'),
    cvVersion: clampString(record.cvVersion, 300),
    status: safeStatus,
    feedback: clampString(record.feedback, 1000),
    lastUpdate: clampString(record.lastUpdate, 64, record.date || new Date().toISOString().split('T')[0]),
    updatedAt: serverTimestamp(),
  };

  if (record.compensation !== undefined) payload.compensation = clampString(record.compensation, 120);
  if (record.targetRoles !== undefined) payload.targetRoles = clampString(record.targetRoles, 400);
  if (record.milanOffice !== undefined) payload.milanOffice = clampString(record.milanOffice, 200);
  if (record.priority !== undefined) payload.priority = clampString(record.priority, 32);
  if (record.reason !== undefined) payload.reason = clampString(record.reason, 1000);
  if (record.nextStep !== undefined) payload.nextStep = clampString(record.nextStep, 500);
  if (record.targetAccount !== undefined) payload.targetAccount = clampString(record.targetAccount, 300);
  if (record.channel !== undefined) payload.channel = clampString(record.channel, 200);
  if (record.purpose !== undefined) payload.purpose = clampString(record.purpose, 500);
  if (record.messageType !== undefined) payload.messageType = clampString(record.messageType, 120);
  if (typeof record.portfolioOffered === 'boolean') payload.portfolioOffered = record.portfolioOffered;
  if (record.notes !== undefined) payload.notes = clampString(record.notes, 4000);

  if (includeCreateMeta) {
    payload.ownerUid = clampString(ownerUid, 128);
    payload.id = sanitizeId(record.id);
    payload.createdAt = serverTimestamp();
  }

  return payload;
}

export async function loadVaultRecords(uid: string): Promise<{ records: ApplicationRecord[]; vaultIds: Set<string> }> {
  const path = 'vaultRecords';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid), limit(500));
    const snap = await getDocs(q);
    const records: ApplicationRecord[] = [];
    const vaultIds = new Set<string>();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const rec: ApplicationRecord = {
        id: String(data.id || docSnap.id),
        category: (data.category || 'application') as ApplicationRecord['category'],
        date: String(data.date || ''),
        company: String(data.company || ''),
        position: String(data.position || ''),
        applicationLink: String(data.applicationLink || ''),
        applicationChannels: String(data.applicationChannels || ''),
        cvVersion: String(data.cvVersion || ''),
        status: (data.status || 'Applied') as ApplicationRecord['status'],
        feedback: String(data.feedback || ''),
        lastUpdate: String(data.lastUpdate || ''),
        ...(data.compensation !== undefined ? { compensation: String(data.compensation) } : {}),
        ...(data.targetRoles !== undefined ? { targetRoles: String(data.targetRoles) } : {}),
        ...(data.milanOffice !== undefined ? { milanOffice: String(data.milanOffice) } : {}),
        ...(data.priority !== undefined ? { priority: data.priority as ApplicationRecord['priority'] } : {}),
        ...(data.reason !== undefined ? { reason: String(data.reason) } : {}),
        ...(data.nextStep !== undefined ? { nextStep: String(data.nextStep) } : {}),
        ...(data.targetAccount !== undefined ? { targetAccount: String(data.targetAccount) } : {}),
        ...(data.channel !== undefined ? { channel: String(data.channel) } : {}),
        ...(data.purpose !== undefined ? { purpose: String(data.purpose) } : {}),
        ...(data.messageType !== undefined ? { messageType: String(data.messageType) } : {}),
        ...(typeof data.portfolioOffered === 'boolean' ? { portfolioOffered: data.portfolioOffered } : {}),
        ...(data.notes !== undefined ? { notes: String(data.notes) } : {}),
      };
      records.push(rec);
      vaultIds.add(rec.id);
    });
    return { records, vaultIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createVaultRecord(record: ApplicationRecord, uid: string): Promise<void> {
  const safeId = sanitizeId(record.id);
  const path = `vaultRecords/${safeId}`;
  try {
    await setDoc(doc(db, 'vaultRecords', safeId), buildVaultRecordPayload(record, uid, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVaultRecord(record: ApplicationRecord, uid: string): Promise<void> {
  const safeId = sanitizeId(record.id);
  const path = `vaultRecords/${safeId}`;
  try {
    await updateDoc(doc(db, 'vaultRecords', safeId), buildVaultRecordPayload(record, uid, false));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVaultRecord(recordId: string): Promise<void> {
  const safeId = sanitizeId(recordId);
  const path = `vaultRecords/${safeId}`;
  try {
    await deleteDoc(doc(db, 'vaultRecords', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMissingVaultRecords(
  records: ApplicationRecord[],
  existingVaultIds: Set<string>,
  uid: string
): Promise<number> {
  const missing = records.filter((r) => !existingVaultIds.has(sanitizeId(r.id)));
  if (missing.length === 0) return 0;

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const rec of chunk) {
        const safeId = sanitizeId(rec.id);
        batch.set(doc(db, 'vaultRecords', safeId), buildVaultRecordPayload(rec, uid, true));
        existingVaultIds.add(safeId);
      }
      await batch.commit();
    }
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vaultRecords');
  }
}

export async function loadVaultStudios(
  uid: string
): Promise<Map<string, { pipelineStatus: PipelineStatus; notes?: string }>> {
  const path = 'vaultStudios';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid), limit(300));
    const snap = await getDocs(q);
    const map = new Map<string, { pipelineStatus: PipelineStatus; notes?: string }>();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const status = data.pipelineStatus as PipelineStatus;
      if (ALLOWED_PIPELINE_STATUSES.has(status)) {
        map.set(String(data.id || docSnap.id), {
          pipelineStatus: status,
          ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
        });
      }
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveVaultStudioStatus(
  studioId: string,
  pipelineStatus: PipelineStatus,
  uid: string,
  existsInVault: boolean,
  notes?: string
): Promise<void> {
  const safeId = sanitizeId(studioId);
  const safeStatus: PipelineStatus = ALLOWED_PIPELINE_STATUSES.has(pipelineStatus)
    ? pipelineStatus
    : 'discovered';
  const path = `vaultStudios/${safeId}`;
  try {
    if (existsInVault) {
      const payload: Record<string, unknown> = {
        pipelineStatus: safeStatus,
        updatedAt: serverTimestamp(),
      };
      if (notes !== undefined) payload.notes = clampString(notes, 2000);
      await updateDoc(doc(db, 'vaultStudios', safeId), payload);
    } else {
      const payload: Record<string, unknown> = {
        ownerUid: clampString(uid, 128),
        id: safeId,
        pipelineStatus: safeStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (notes !== undefined) payload.notes = clampString(notes, 2000);
      await setDoc(doc(db, 'vaultStudios', safeId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, existsInVault ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}
