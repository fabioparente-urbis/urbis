-- Slot 5: troca a citação da IN 8/2023 (revogada pela IN 2/2025, art. 19, I) no checklist.
-- JÁ APLICADO em produção em 22/12/2026, com ok do Fábio. Rodar de novo não muda nada.
-- Títulos de grupo: aplicabilidade.ts, macFiltros.ts e rastreabilidade/macSlot5.ts usam o mesmo texto.
update mac_checklist_itens
   set grupo = replace(replace(grupo,
         'INSTRUÇÃO NORMATIVA Nº8 01/10/2023', 'INSTRUÇÃO NORMATIVA Nº 2 DE 22/05/2025'),
         'INSTRUÇÃO NORMAT Nº8 01/10/2023', 'INSTRUÇÃO NORMAT Nº 2 DE 22/05/2025')
 where modelo_id = '88451782-86ed-47b5-b34c-e2e2b8f3a99f' and grupo like '%Nº8 01/10/2023';

update mac_checklist_itens
   set texto = replace(texto, 'ver: inst. Normativa 08 Arts. 4º e 5º', 'ver: Inst. Normativa 2/2025, art. 6º')
 where id = '61182650-7a3b-4a7f-984a-a911e0d7251d';

update mac_checklist_itens
   set texto = replace(replace(texto,
         'anexo I da lei de Atividade e Inst. Normativa 08', 'Anexo I da Lei de Atividade e tabela da IN Conjunta 3/2026'),
         'ver: inst. Normativa 08 Arts. 4º e 5º', 'ver: IN 2/2025, arts. 5º e 6º')
 where id = '4b331dbd-1c22-494f-8d06-7c4739858699';

update mac_slot5_filtros
   set grupos = array_replace(grupos,
         'EXIGENCIA DE CARGA E DESCARGA – LEI DE ATIVI N°10.8450 DE 04/11/22 e INSTRUÇÃO NORMATIVA Nº8 01/10/2023',
         'EXIGENCIA DE CARGA E DESCARGA – LEI DE ATIVI N°10.8450 DE 04/11/22 e INSTRUÇÃO NORMATIVA Nº 2 DE 22/05/2025')
 where id = '08698de9-3d78-478f-86ec-17915ce07bea';
