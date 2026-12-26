// src/pessoas/dto/importar-pessoas.dto.ts
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

// Uma linha da planilha, já lida pelo frontend.
// dataNascimento chega como "YYYY-MM-DD" (ou null se vazia/inválida).
export class ImportarLinhaDto {
  @IsInt()
  linha!: number; // número da linha no Excel (para mensagens de erro)

  @IsString()
  @IsOptional()
  nomeCompleto?: string | null;

  @IsString()
  @IsOptional()
  dataNascimento?: string | null;

  @IsString()
  @IsOptional()
  codigoDizimista?: string | null;

  @IsString()
  @IsOptional()
  conjuge?: string | null;

  @IsString()
  @IsOptional()
  telefone?: string | null;

  @IsString()
  @IsOptional()
  endereco?: string | null;

  @IsString()
  @IsOptional()
  bairro?: string | null;

  @IsString()
  @IsOptional()
  comunidade?: string | null;

  @IsString()
  @IsOptional()
  inativo?: string | null;
}

export class ImportarPessoasDto {
  // Comunidade escolhida no seletor do site. Se vier vazia, cada linha
  // precisa trazer a coluna "Comunidade".
  @IsString()
  @IsOptional()
  organizationId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ImportarLinhaDto)
  linhas!: ImportarLinhaDto[];
}

export type StatusImportacao =
  | 'criada'
  | 'atualizada'
  | 'sem_alteracao'
  | 'erro'
  | 'aviso';

export interface ResultadoLinhaImportacao {
  linha: number;
  status: StatusImportacao;
  mensagem?: string;
}
