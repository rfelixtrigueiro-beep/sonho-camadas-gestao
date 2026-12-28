# Precificação gráfica — homologação

1. Em Cadastros > Equipamentos, confira ou cadastre Viúva Negra (Epson L1250) e Brother ScanNCut SDX85 com potência média, tarifa e custo por hora.
2. Cadastre papel/vinil por folha (un), tinta, desgaste de lâmina/base e acabamento conforme o consumo real. Marque por lote do orçamento apenas os custos únicos.
3. Em Produtos e custos, escolha Gráfica e personalizados. Informe capacidade por folha, tempo de impressão e recorte, trabalho, perdas, arte, margem, comissão, impostos e quantidade do pedido.
4. A quantidade de folhas é arredondada para cima; a arte entra uma vez no custo e recebe margem/taxas. A reserva de perdas incide sobre os custos de produção por folha. Insumos marcados para o orçamento inteiro seguem a regra anterior, sem margem.
5. Salve cada cálculo como simulação. No painel Orçamento híbrido, selecione as simulações, ajuste quantidades e desconto, e gere um PDF com as linhas e o total.
6. No ambiente de desenvolvimento, a simulação gráfica fica no histórico de desenvolvimento; criar produto gráfico no catálogo compartilhado está desabilitado durante homologação.

Não é necessária alteração na tabela: o cálculo é armazenado no JSON da ficha existente. Os valores reais de custo dos equipamentos e insumos devem ser informados pelo operador. Execute os testes com `node --experimental-strip-types tests/pricing-graphic.test.mjs`.

A produção permanece na branch main até aprovação.
