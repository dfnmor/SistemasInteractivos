import { Router } from 'express';
import { autorizarPerfil, requerirSesion, requerirTutor } from './tutorRoutes';
import {
  getCuentos,
  getCuentoById,
  registrarProgresoCuento,
} from '../controllers/cuentosController';

const router = Router();

// GET /api/cuentos?tipo=LSM&nivel_lectura=NO_LECTOR&id_perfil=1 (CU-03)
router.get('/', requerirSesion, autorizarPerfil((req) => req.query.id_perfil), getCuentos);

// GET /api/cuentos/:id -> Detalle del cuento y ejercicios NUI/AR (CU-04)
router.get('/:id', requerirSesion, getCuentoById);

// POST /api/cuentos/:id/progreso -> Registrar avance o finalización del cuento (CU-04 / RF-02 / RF-10)
router.post('/:id/progreso', requerirTutor, autorizarPerfil((req) => req.body?.id_perfil), registrarProgresoCuento);

export default router;

