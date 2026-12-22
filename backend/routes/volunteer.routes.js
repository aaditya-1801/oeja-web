import express from 'express';

const router = express.Router();

// Retained as a compatibility response for outdated mobile clients.
router.use((_req, res) => res.status(410).json({ message: 'Volunteer dashboard retired. Register as a Rekha Helper.' }));

export default router;
