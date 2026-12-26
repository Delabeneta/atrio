import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  HttpException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePessoaDto } from './dto/create-pessoa.dto';
import { UpdatePessoaDto } from './dto/update-pessoa.dto';
import { AprovarPendenteDto } from './dto/aprovar-pendente.dto';
import {
  ImportarLinhaDto,
  ImportarPessoasDto,
  ResultadoLinhaImportacao,
} from './dto/importar-pessoas.dto';
import { AuditLogService } from 'src/audit-log/audit-log.service';

@Injectable()
export class PessoasService {
  private readonly logger = new Logger(PessoasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  private getOrganizationFilter(user: any) {
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
      return {};
    }

    if (user.organizationId) {
      return { organizationId: user.organizationId };
    }

    return { id: 'none' };
  }

  private async canAccess(user: any, pessoaId: string): Promise<boolean> {
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
      return true;
    }

    const pessoa = await this.prisma.pessoa.findUnique({
      where: { id: pessoaId },
      select: { organizationId: true },
    });

    if (!pessoa) return false;

    return pessoa.organizationId === user.organizationId;
  }

  async findAll(user: any) {
    const where = this.getOrganizationFilter(user);
    return this.prisma.pessoa.findMany({
      where,
      orderBy: { nomeCompleto: 'asc' },
    });
  }

  async findOne(id: string, user: any) {
    if (!(await this.canAccess(user, id))) {
      throw new ForbiddenException(
        'Você não tem permissão para acessar esta pessoa',
      );
    }

    return this.prisma.pessoa.findUnique({ where: { id } });
  }

  async create(createPessoaDto: CreatePessoaDto, user: any) {
    let organizationId = createPessoaDto.organizationId;

    if (user.role === 'COORDENADOR' || user.role === 'LIDER') {
      organizationId = user.organizationId;

      if (!organizationId) {
        throw new ForbiddenException(
          'Você não está vinculado a uma comunidade',
        );
      }
    }

    let codigoDizimista = createPessoaDto.codigoDizimista;
    if (createPessoaDto.ehDizimista && !codigoDizimista && organizationId) {
      codigoDizimista = await this.gerarCodigoDizimista(organizationId);
    }

    const dataNascimento = new Date(createPessoaDto.dataNascimento);

    const data: any = {
      nomeCompleto: createPessoaDto.nomeCompleto,
      dataNascimento,
      status: createPessoaDto.status || 'ativo',
      organizationId: organizationId || null,
      ehDizimista: createPessoaDto.ehDizimista || false,
      codigoDizimista: codigoDizimista || null,
    };

    if (createPessoaDto.telefone) data.telefone = createPessoaDto.telefone;
    if (createPessoaDto.endereco) data.endereco = createPessoaDto.endereco;
    if (createPessoaDto.bairro) data.bairro = createPessoaDto.bairro;
    if (createPessoaDto.cep) data.cep = createPessoaDto.cep;
    if (createPessoaDto.comunidadeContribui)
      data.comunidadeContribui = createPessoaDto.comunidadeContribui;
    if (createPessoaDto.estadoCivil)
      data.estadoCivil = createPessoaDto.estadoCivil;
    if (createPessoaDto.batizado !== undefined)
      data.batizado = createPessoaDto.batizado;
    if (createPessoaDto.desejaBatismo !== undefined)
      data.desejaBatismo = createPessoaDto.desejaBatismo;
    if (createPessoaDto.catequista !== undefined)
      data.catequista = createPessoaDto.catequista;
    if (createPessoaDto.desejaCatequese !== undefined)
      data.desejaCatequese = createPessoaDto.desejaCatequese;
    if (createPessoaDto.confessaRegularmente !== undefined)
      data.confessaRegularmente = createPessoaDto.confessaRegularmente;
    if (createPessoaDto.frequenciaMissa)
      data.frequenciaMissa = createPessoaDto.frequenciaMissa;
    if (createPessoaDto.temEucaristia !== undefined)
      data.temEucaristia = createPessoaDto.temEucaristia;
    if (createPessoaDto.temCrisma !== undefined)
      data.temCrisma = createPessoaDto.temCrisma;
    if (createPessoaDto.temMatrimonio !== undefined)
      data.temMatrimonio = createPessoaDto.temMatrimonio;
    if (createPessoaDto.movimentosPastorais)
      data.movimentosPastorais = createPessoaDto.movimentosPastorais;
    if (createPessoaDto.observacoes)
      data.observacoes = createPessoaDto.observacoes;
    if (createPessoaDto.situacaoDizimista)
      data.situacaoDizimista = createPessoaDto.situacaoDizimista;

    if (createPessoaDto.conjuge) data.conjuge = createPessoaDto.conjuge;
    if (createPessoaDto.filhos && createPessoaDto.filhos.length > 0)
      data.filhos = createPessoaDto.filhos;

    const pessoa = await this.prisma.pessoa.create({ data });
    await this.auditLog.log({
      actorId: user.id,
      action: 'CREATE',
      entity: 'Pessoa',
      entityId: pessoa.id,
      details: { nomeCompleto: pessoa.nomeCompleto },
    });
    return pessoa;
  }

  async update(id: string, updatePessoaDto: UpdatePessoaDto, user: any) {
    if (!(await this.canAccess(user, id))) {
      throw new ForbiddenException(
        'Você não tem permissão para editar esta pessoa',
      );
    }

    const data: any = {};
    Object.keys(updatePessoaDto).forEach((key) => {
      const value = (updatePessoaDto as any)[key];
      if (value !== undefined && value !== null) {
        if (key === 'dataNascimento' && value) {
          data[key] = new Date(value);
        } else {
          data[key] = value;
        }
      }
    });

    const pessoa = await this.prisma.pessoa.update({ where: { id }, data });
    await this.auditLog.log({
      actorId: user.id,
      action: 'UPDATE',
      entity: 'Pessoa',
      entityId: id,
      details: { camposAlterados: Object.keys(data) },
    });
    return pessoa;
  }

  async updateStatus(id: string, status: string, user: any) {
    if (!(await this.canAccess(user, id))) {
      throw new ForbiddenException(
        'Você não tem permissão para alterar esta pessoa',
      );
    }

    const validStatus = ['ativo', 'inativo', 'pendente', 'rejeitado'];
    if (!validStatus.includes(status)) {
      throw new BadRequestException(
        `Status inválido. Use: ${validStatus.join(', ')}`,
      );
    }

    return this.prisma.pessoa.update({
      where: { id },
      data: { status },
    });
  }

  async remove(id: string, user: any) {
    if (!(await this.canAccess(user, id))) {
      throw new ForbiddenException(
        'Você não tem permissão para excluir esta pessoa',
      );
    }

    if (user.role === 'LIDER') {
      throw new ForbiddenException('Líder não pode excluir pessoas');
    }

    const pessoa = await this.prisma.pessoa.delete({ where: { id } });
    await this.auditLog.log({
      actorId: user.id,
      action: 'DELETE',
      entity: 'Pessoa',
      entityId: id,
      details: { nomeCompleto: pessoa.nomeCompleto },
    });
    return pessoa;
  }

  // COORDENADOR agora pode aprovar/rejeitar fiéis da própria comunidade.
  // LIDER continua sem essa permissão.
  async aprovarPendente(id: string, dto: AprovarPendenteDto, user: any) {
    if (user.role === 'LIDER') {
      throw new ForbiddenException(
        'Líder não pode aprovar ou rejeitar cadastros',
      );
    }

    const pessoa = await this.prisma.pessoa.findUnique({ where: { id } });
    if (!pessoa) {
      throw new NotFoundException('Pessoa não encontrada');
    }

    // COORDENADOR só pode decidir sobre fiéis da própria comunidade.
    if (
      user.role === 'COORDENADOR' &&
      pessoa.organizationId !== user.organizationId
    ) {
      throw new ForbiddenException(
        'Você não tem permissão para aprovar fiéis de outra comunidade',
      );
    }

    if (dto.aprovado) {
      let codigoDizimista = pessoa.codigoDizimista;
      if (pessoa.ehDizimista && !codigoDizimista && pessoa.organizationId) {
        codigoDizimista = await this.gerarCodigoDizimista(
          pessoa.organizationId,
        );
      }

      const atualizado = await this.prisma.pessoa.update({
        where: { id },
        data: {
          status: 'ativo',
          codigoDizimista,
          observacoes: dto.observacao
            ? `Aprovado: ${dto.observacao}`
            : 'Aprovado',
        },
      });
      await this.auditLog.log({
        actorId: user.id,
        action: 'APPROVE',
        entity: 'Pessoa',
        entityId: id,
        details: { codigoDizimista, observacao: dto.observacao },
      });
      return atualizado;
    }
    const atualizado = await this.prisma.pessoa.update({
      where: { id },
      data: {
        status: 'rejeitado',
        observacoes: dto.observacao
          ? `Rejeitado: ${dto.observacao}`
          : 'Rejeitado',
      },
    });
    await this.auditLog.log({
      actorId: user.id,
      action: 'REJECT',
      entity: 'Pessoa',
      entityId: id,
      details: { observacao: dto.observacao },
    });
    return atualizado;
  }

  async getPendentes(user: any) {
    const where = this.getOrganizationFilter(user);
    return this.prisma.pessoa.findMany({
      where: { ...where, status: 'pendente' },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ===================== IMPORTAÇÃO DE PLANILHA =====================

  private limpar(v?: string | null): string | null {
    if (v === null || v === undefined) return null;
    const t = String(v).trim();
    return t === '' ? null : t;
  }

  // minúsculo, sem acento, sem espaços duplicados — só para comparar textos
  private normalizarTexto(v?: string | null): string {
    return (v ?? '')
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  // Aceita só "YYYY-MM-DD" com data real. Retorna null se inválida.
  private parseDataIso(v?: string | null): Date | null {
    const t = this.limpar(v);
    if (!t) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!m) return null;
    const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    if (
      d.getUTCFullYear() !== ano ||
      d.getUTCMonth() !== mes - 1 ||
      d.getUTCDate() !== dia
    ) {
      return null;
    }
    return d;
  }

  private mensagemErroImportacao(err: any, linha: number): string {
    if (err instanceof HttpException) {
      const r: any = err.getResponse();
      const msg = typeof r === 'string' ? r : (r?.message ?? err.message);
      return Array.isArray(msg) ? msg.join('; ') : String(msg);
    }
    if (err?.code === 'P2002') {
      const alvo = Array.isArray(err.meta?.target)
        ? err.meta.target.join(', ')
        : (err.meta?.target ?? 'campo único');
      return `Valor duplicado (${alvo}) — já existe outro registro com esse valor`;
    }
    this.logger.error(`Importação: erro inesperado na linha ${linha}: ${err}`);
    return 'Erro interno ao salvar esta linha';
  }

  async importar(dto: ImportarPessoasDto, user: any) {
    // 1) Comunidade fixa: COORDENADOR/LIDER sempre a própria; admin, a escolhida no site.
    let organizationIdFixa: string | null = null;
    if (user.role === 'COORDENADOR' || user.role === 'LIDER') {
      if (!user.organizationId) {
        throw new ForbiddenException(
          'Você não está vinculado a uma comunidade',
        );
      }
      organizationIdFixa = user.organizationId;
    } else if (dto.organizationId) {
      organizationIdFixa = dto.organizationId;
    }

    // 2) Carrega as comunidades uma vez só por lote
    const organizations = await this.prisma.organization.findMany({
      select: { id: true, nome: true },
    });

    if (
      organizationIdFixa &&
      !organizations.some((o) => o.id === organizationIdFixa)
    ) {
      throw new NotFoundException('Comunidade não encontrada');
    }

    const orgsPorNome = new Map<string, { id: string; nome: string }[]>();
    for (const org of organizations) {
      const chave = this.normalizarTexto(org.nome);
      orgsPorNome.set(chave, [...(orgsPorNome.get(chave) ?? []), org]);
    }

    // 3) Linha a linha (em sequência, para o código de dizimista não colidir).
    //    Uma linha com problema NUNCA derruba as outras.
    const resultados: ResultadoLinhaImportacao[] = [];
    for (const linha of dto.linhas) {
      try {
        resultados.push(
          await this.importarLinha(
            linha,
            organizationIdFixa,
            orgsPorNome,
            user,
          ),
        );
      } catch (err) {
        resultados.push({
          linha: linha.linha,
          status: 'erro',
          mensagem: this.mensagemErroImportacao(err, linha.linha),
        });
      }
    }

    return { resultados };
  }

  private async importarLinha(
    linha: ImportarLinhaDto,
    organizationIdFixa: string | null,
    orgsPorNome: Map<string, { id: string; nome: string }[]>,
    user: any,
  ): Promise<ResultadoLinhaImportacao> {
    const n = linha.linha;
    const erro = (mensagem: string): ResultadoLinhaImportacao => ({
      linha: n,
      status: 'erro',
      mensagem,
    });

    const nome = this.limpar(linha.nomeCompleto)?.toUpperCase();
    if (!nome) return erro('Nome vazio');

    // --- identifica a comunidade ---
    let organizationId = organizationIdFixa;
    if (!organizationId) {
      const nomeComunidade = this.limpar(linha.comunidade);
      if (!nomeComunidade) {
        return erro(
          'Comunidade não informada (selecione uma comunidade ou preencha a coluna "Comunidade")',
        );
      }
      const encontradas =
        orgsPorNome.get(this.normalizarTexto(nomeComunidade)) ?? [];
      if (encontradas.length === 0) {
        return erro(`Comunidade "${nomeComunidade}" não encontrada`);
      }
      if (encontradas.length > 1) {
        return erro(
          `Existe mais de uma comunidade chamada "${nomeComunidade}"`,
        );
      }
      organizationId = encontradas[0].id;
    }

    // código 0 (ou 00, 000…) significa "sem código": salvamos null
    // (o banco aceita vários null numa coluna @unique)
    const codigoBruto = this.limpar(linha.codigoDizimista);
    const codigo =
      codigoBruto && Number(codigoBruto) === 0 ? null : codigoBruto;

    // coluna "Inativo": vazio = a planilha não informou
    const inativoTexto = this.limpar(linha.inativo)?.toLowerCase() ?? null;
    const inativoInformado = inativoTexto !== null;
    const inativo = ['1', 'sim', 'true', 's'].includes(inativoTexto ?? '');
    const dataNascimento = this.parseDataIso(linha.dataNascimento);
    const telefone = this.limpar(linha.telefone);
    const endereco = this.limpar(linha.endereco)?.toUpperCase() ?? null;
    const bairro = this.limpar(linha.bairro)?.toUpperCase() ?? null;
    const conjuge = this.limpar(linha.conjuge)?.toUpperCase() ?? null;

    // --- a pessoa já existe? primeiro pelo código, depois por nome + nascimento ---
    let existente: any = null;

    if (codigo) {
      const porCodigo = await this.prisma.pessoa.findUnique({
        where: { codigoDizimista: codigo },
      });
      if (porCodigo) {
        if (
          porCodigo.organizationId &&
          porCodigo.organizationId !== organizationId
        ) {
          return erro(
            `Código ${codigo} já pertence a alguém de outra comunidade`,
          );
        }
        if (
          this.normalizarTexto(porCodigo.nomeCompleto) !==
          this.normalizarTexto(nome)
        ) {
          return erro(
            `Código ${codigo} já pertence a "${porCodigo.nomeCompleto}" (nome diferente na planilha)`,
          );
        }
        existente = porCodigo;
      }
    }

    if (!existente && dataNascimento) {
      existente = await this.prisma.pessoa.findFirst({
        where: {
          dataNascimento,
          nomeCompleto: { equals: nome, mode: 'insensitive' },
          OR: [{ organizationId }, { organizationId: null }],
        },
      });
    }

    // --- JÁ EXISTE: só preenche o que está vazio, nunca sobrescreve ---
    if (existente) {
      const data: any = {};
      const campos: string[] = [];

      if (!this.limpar(existente.telefone) && telefone) {
        data.telefone = telefone;
        campos.push('telefone');
      }
      if (!this.limpar(existente.endereco) && endereco) {
        data.endereco = endereco;
        campos.push('endereço');
      }
      if (!this.limpar(existente.bairro) && bairro) {
        data.bairro = bairro;
        campos.push('bairro');
      }
      if (!this.limpar(existente.codigoDizimista) && codigo) {
        const emUso = await this.prisma.pessoa.findUnique({
          where: { codigoDizimista: codigo },
          select: { id: true },
        });
        if (!emUso) {
          data.codigoDizimista = codigo;
          campos.push('código');
        }
      }
      const cj = existente.conjuge as any;
      if (conjuge && !this.limpar(cj?.nome)) {
        data.conjuge = {
          ...(cj && typeof cj === 'object' ? cj : {}),
          nome: conjuge,
        };
        campos.push('cônjuge');
      }
      if (!existente.organizationId) {
        data.organizationId = organizationId;
        campos.push('comunidade');
      }

      // planilha diz "inativo" e no sistema está ativo → inativa
      if (inativo && existente.status !== 'inativo') {
        data.status = 'inativo';
        campos.push('status inativo');
      }

      // planilha diz "ativo" mas no sistema já está inativo → só avisa
      const aviso =
        inativoInformado && !inativo && existente.status === 'inativo'
          ? `${nome}: está INATIVO no sistema, mas a planilha o marca como ativo (status não foi alterado, confira)`
          : null;

      if (campos.length === 0) {
        if (aviso) return { linha: n, status: 'aviso', mensagem: aviso };
        return {
          linha: n,
          status: 'sem_alteracao',
          mensagem: `${nome}: já cadastrado, nada novo para atualizar`,
        };
      }

      await this.prisma.pessoa.update({ where: { id: existente.id }, data });
      await this.auditLog.log({
        actorId: user.id,
        action: 'UPDATE',
        entity: 'Pessoa',
        entityId: existente.id,
        details: { camposAlterados: Object.keys(data), origem: 'importacao' },
      });
      return {
        linha: n,
        status: aviso ? 'aviso' : 'atualizada',
        mensagem: aviso
          ? `${aviso} (também preenchido: ${campos.join(', ')})`
          : `${nome}: preenchido ${campos.join(', ')}`,
      };
    }

    // --- NÃO EXISTE: cria ---
    if (!dataNascimento) {
      return erro('Data de nascimento ausente ou inválida');
    }

    // inativo não consome número da sequência da comunidade
    const codigoDizimista = inativo
      ? null
      : (codigo ?? (await this.gerarCodigoDizimista(organizationId)));

    const data: any = {
      nomeCompleto: nome,
      dataNascimento,
      status: inativo ? 'inativo' : 'ativo',
      ehDizimista: true,
      organizationId,
      codigoDizimista,
    };

    if (telefone) data.telefone = telefone;
    if (endereco) data.endereco = endereco;
    if (bairro) data.bairro = bairro;
    if (conjuge) data.conjuge = { nome: conjuge, dataNascimento: null };

    const pessoa = await this.prisma.pessoa.create({ data });
    await this.auditLog.log({
      actorId: user.id,
      action: 'CREATE',
      entity: 'Pessoa',
      entityId: pessoa.id,
      details: { nomeCompleto: pessoa.nomeCompleto, origem: 'importacao' },
    });
    return { linha: n, status: 'criada', mensagem: `${nome} cadastrado` };
  }

  private async gerarCodigoDizimista(organizationId: string): Promise<string> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new NotFoundException('Organização não encontrada');
    }

    let proximo = org.proximoCodigoDizimista || 10000;

    const ultimoUsado = await this.prisma.pessoa.findFirst({
      where: {
        organizationId,
        codigoDizimista: { not: null },
      },
      orderBy: { codigoDizimista: 'desc' },
      select: { codigoDizimista: true },
    });

    if (ultimoUsado?.codigoDizimista) {
      const num = parseInt(ultimoUsado.codigoDizimista);
      if (!isNaN(num) && num >= proximo) {
        proximo = num + 1;
      }
    }

    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { proximoCodigoDizimista: proximo },
    });

    return proximo.toString();
  }
}
