import express from 'express';
import { getHospital, listHospitals } from '../controllers/hospital.controller.js';

const router = express.Router();
router.get('/', listHospitals);
router.get('/:hospitalId', getHospital);
export default router;
