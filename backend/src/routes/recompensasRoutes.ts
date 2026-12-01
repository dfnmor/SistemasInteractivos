import { Router } from 'express';
import { autorizarPerfil, requerirSesion } from './tutorRoutes';
import {
  getRecompensas,
  canjearRecompensa,
} from '../controllers/recompensasController';

const router = Router();

// GET /api/recompensas?id_perfil=1 -> Catálogo de trofeos y estado de desbloqueo (RF-11)
router.get('/', requerirSesion, autorizarPerfil((req) => req.query.id_perfil), getRecompensas);

// POST /api/recompensas/canjear -> Canjear recompensa por puntos acumulados (CU-09)
router.post('/canjear', requerirSesion, autorizarPerfil((req) => req.body?.id_perfil), canjearRecompensa);

export default router;

