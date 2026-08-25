import { Solve } from "../../../domain/entities/solve.js";
import { Penalty } from "../../../domain/values/penalty.js";
import { createSolveDto } from "../dto/solve_dto.js";

/**
 * Convierte una entidad Solve a DTO (penalty como valor crudo persistible).
 * @param {Solve} solve
 * @returns {import("../dto/solve_dto.js").SolveDto}
 */
export function solveToDto(solve) {
  return createSolveDto({
    id: solve.id ?? undefined,
    sessionId: solve.sessionId,
    event: solve.event,
    modality: solve.modality,
    timeMs: solve.timeMs,
    scramble: solve.scramble,
    penalty: solve.penalty.value,
    createdAt: solve.createdAt,
    updatedAt: solve.updatedAt,
    isDeleted: solve.isDeleted,
    deletedAt: solve.deletedAt,
  });
}

/**
 * Convierte un DTO de solve a entidad (penalty como value object).
 * @param {import("../dto/solve_dto.js").SolveDto} dto
 * @returns {Solve}
 */
export function dtoToSolve(dto) {
  return new Solve({
    id: dto.id,
    sessionId: dto.sessionId,
    event: dto.event,
    modality: dto.modality,
    timeMs: dto.timeMs,
    scramble: dto.scramble,
    penalty: Penalty.from(dto.penalty),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt ?? null,
    isDeleted: dto.isDeleted ?? false,
    deletedAt: dto.deletedAt ?? null,
  });
}
