import { Session } from "../../../domain/entities/session.js";
import { createSessionDto } from "../dto/session_dto.js";

/**
 * Convierte una entidad Session a DTO.
 * @param {Session} session
 * @returns {import("../dto/session_dto.js").SessionDto}
 */
export function sessionToDto(session) {
  return createSessionDto({
    id: session.id,
    event: session.event,
    modality: session.modality,
    name: session.name,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    isDeleted: session.isDeleted,
    deletedAt: session.deletedAt,
    isDefault: session.isDefault,
  });
}

/**
 * Convierte un DTO de sesión a entidad.
 * @param {import("../dto/session_dto.js").SessionDto} dto
 * @returns {Session}
 */
export function dtoToSession(dto) {
  return new Session({
    id: dto.id,
    event: dto.event,
    modality: dto.modality,
    name: dto.name,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt ?? null,
    isDeleted: dto.isDeleted ?? false,
    deletedAt: dto.deletedAt ?? null,
    isDefault: dto.isDefault ?? false,
  });
}
