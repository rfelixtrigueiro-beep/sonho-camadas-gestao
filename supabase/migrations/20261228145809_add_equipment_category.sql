alter table public.farm_printers
  add column categoria text,
  add constraint farm_printers_categoria_check check (categoria in ('impressao_3d', 'grafica_rapida', 'outros'));
