import { ApplicationRecord, RecordCategory } from '../types';

export type RecordSortField = 'date' | 'id' | 'company' | 'status';
export type RecordSortDirection = 'asc' | 'desc';

/**
 * Universal sorting engine with field and direction support:
 * - date (default): newest to oldest or oldest to newest (with ID tiebreaker)
 * - id: APP-39 to APP-01 (desc) or APP-01 to APP-39 (asc)
 * - company: A-Z or Z-A
 * - status: Workflow or alphabetical
 */
export function sortRecords(
  list: ApplicationRecord[],
  field: RecordSortField = 'date',
  direction: RecordSortDirection = 'desc'
): ApplicationRecord[] {
  if (!Array.isArray(list)) return [];

  const copy = [...list];
  return copy.sort((a, b) => {
    let result = 0;

    if (field === 'date') {
      const dateA = a.date || '';
      const dateB = b.date || '';
      const isDatedA = /^\d{4}/.test(dateA);
      const isDatedB = /^\d{4}/.test(dateB);
      if (isDatedA !== isDatedB) {
        result = isDatedA ? 1 : -1;
      } else if (dateA !== dateB) {
        result = dateA.localeCompare(dateB);
      } else {
        // Tie breaker for same date: Category hierarchy, then Numeric ID
        const catPriority: Record<string, number> = { application: 1, target: 2, outreach: 3 };
        const pA = catPriority[a.category] || 4;
        const pB = catPriority[b.category] || 4;
        if (pA !== pB) {
          result = pB - pA; // Will be flipped if direction is desc
        } else {
          const numA = parseInt((a.id || '').replace(/\D/g, '') || '0', 10);
          const numB = parseInt((b.id || '').replace(/\D/g, '') || '0', 10);
          result = numA - numB;
        }
      }
    } else if (field === 'id') {
      const catPriority: Record<string, number> = { application: 1, target: 2, outreach: 3 };
      const pA = catPriority[a.category] || 4;
      const pB = catPriority[b.category] || 4;
      if (pA !== pB) {
        result = pB - pA;
      } else {
        const numA = parseInt((a.id || '').replace(/\D/g, '') || '0', 10);
        const numB = parseInt((b.id || '').replace(/\D/g, '') || '0', 10);
        result = numA - numB;
      }
    } else if (field === 'company') {
      result = (a.company || '').localeCompare(b.company || '');
    } else if (field === 'status') {
      result = (a.status || '').localeCompare(b.status || '');
    }

    return direction === 'desc' ? -result : result;
  });
}

/**
 * Strict chronological sorting engine (Newest Date first):
 * 1. Date descending (newest date e.g. 2026-10-01 first, oldest e.g. 2026-08-22 last).
 * 2. Category hierarchy: Applications first, then Target list, then Direct Outreach.
 * 3. Numeric ID descending (e.g. APP-39 before APP-38).
 */
export function sortRecordsByDate(list: ApplicationRecord[]): ApplicationRecord[] {
  return sortRecords(list, 'date', 'desc');
}

// Alias for backwards compatibility
export const sortRecordsStandard = sortRecordsByDate;

/**
 * Calculates the next sequential ID for a given category by finding the
 * maximum existing number among all records with the matching prefix.
 */
export function getNextRecordId(records: ApplicationRecord[], category: RecordCategory): string {
  const prefix = category === 'application' ? 'APP' : category === 'target' ? 'TGT' : 'OUT';

  const numbers = records
    .filter((r) => r.category === category || (r.id && r.id.toUpperCase().startsWith(prefix)))
    .map((r) => {
      const match = r.id.match(new RegExp(`^${prefix}[-_]?(\\d+)`, 'i'));
      if (match && match[1]) {
        return parseInt(match[1], 10);
      }
      return 0;
    })
    .filter((n) => !isNaN(n) && n > 0);

  const maxNum = numbers.length > 0 ? Math.max(...numbers) : 0;
  const nextNum = maxNum + 1;

  if (prefix === 'APP') {
    return `APP-${String(nextNum).padStart(2, '0')}`;
  } else if (prefix === 'TGT') {
    return `TGT-${String(nextNum).padStart(3, '0')}`;
  } else {
    return `OUT-${String(nextNum).padStart(3, '0')}`;
  }
}
