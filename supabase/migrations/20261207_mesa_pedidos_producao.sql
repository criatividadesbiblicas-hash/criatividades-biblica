-- Mesa: pedidos novos de 07/12 (ideia aprovada vira post; quadros aprovados viram vídeo; ajuste na capa).
alter table mesa_pedidos drop constraint mesa_pedidos_tipo_check;
alter table mesa_pedidos add constraint mesa_pedidos_tipo_check check (tipo = any (array['semana','mudar_post','ajuste_card','ajuste_post','ajuste_legenda','ajuste_pronto','comentario_ideia','montar_semana','agendar','produzir_ideia','produzir_video','ajuste_capa']));
