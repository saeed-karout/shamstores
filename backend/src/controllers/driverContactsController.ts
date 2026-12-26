// backend/src/controllers/driverContactsController.ts
//
// إدارة أرقام SOS — خلف `authorize(['super_admin'])` في المسارات. السائق
// يقرؤها من `/delivery/support/contact` مع رقم محلّه وأرقام الطوارئ.

import { Response } from 'express';
import { AuthRequest } from '../types';
import {
  MAX_DRIVER_CONTACTS,
  parseDriverContacts,
  readDriverContacts,
  saveDriverContacts
} from '../services/driverContacts.service';

/** GET /api/platform-settings/driver-contacts */
export const getDriverContacts = async (_req: AuthRequest, res: Response): Promise<void> => {
  res.json({ success: true, data: { contacts: await readDriverContacts(), max: MAX_DRIVER_CONTACTS } });
};

/** PUT /api/platform-settings/driver-contacts { contacts: [...] } — القائمة كاملةً */
export const updateDriverContacts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { contacts, error } = parseDriverContacts(req.body?.contacts);
    if (error) {
      res.status(400).json({ success: false, error });
      return;
    }
    await saveDriverContacts(contacts, req.user?.id);
    res.json({ success: true, message: 'حُفظت أرقام الدعم', data: { contacts, max: MAX_DRIVER_CONTACTS } });
  } catch (error) {
    console.error('Error saving driver contacts:', error);
    res.status(500).json({ success: false, error: 'تعذّر حفظ الأرقام' });
  }
};
