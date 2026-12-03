# Geonexo

Base de trabalho do Desafio 07 do hackathon de Indústria e Energia. A proposta é ajudar geólogos a ler imagens acústicas das paredes de poços do pré-sal, estimar trechos ausentes, mostrar a incerteza e priorizar intervalos para revisão.

## Aplicação de inspeção

Na tela inicial, abra uma amostra WAID, importe um CSV ou retome um projeto recente. Na análise, use a barra inferior para alternar livremente entre **Explorar, Reconstruir, Validar, Revisar e Relatório**. A confirmação da validação vale para o resultado atual. Uma nova reconstrução reabre essa etapa, e mudanças de anotações reabrem a exportação.

O visualizador 2D e a parede cilíndrica no Three.js usam a mesma matriz acústica. O comparador oferece a entrada com lacunas, a previsão bruta, o resultado após o limiar e, na simulação, o OpenCV e a referência. O assistente abre no rodapé e permite escolher entre síntese local e Gemini configurado.

Até oito projetos recentes WAID, com seus resultados e anotações, são salvos no IndexedDB do navegador de origem. Uma aba com uma cópia desatualizada mantém suas edições em memória se outra aba já salvou uma versão mais recente. CSVs próprios e as respectivas anotações ficam na aba que os importou. Exporte o resultado para guardá-lo fora da sessão. O JSON inclui as anotações arquivadas de reconstruções anteriores, com os parâmetros correspondentes.

### Executar no Windows

Requer Git, [uv](https://docs.astral.sh/uv/) e Node.js 22.12 ou superior. Na raiz do repositório, rode:

```powershell
git submodule update --init
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe --index-strategy unsafe-best-match -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
$env:PYTHONPATH = (Resolve-Path backend).Path
.venv/Scripts/python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8000
```

Abra [a aplicação local](http://127.0.0.1:8000/) ou [o contrato OpenAPI](http://127.0.0.1:8000/docs). Com a API em execução, `npm --prefix frontend run dev` abre a versão para desenvolvimento na porta 5173.

O submódulo [backend](https://github.com/LuisFelipeRC1/geonexo-backend/tree/e00b2d995120455f750a157ef7a9924052f6c158) fixa a revisão do projeto de Felipe e preserva suas rotas, documentação, testes e treinamento. O servidor do React acrescenta rotas em `/api/v1/workspace` e reutiliza o motor para ler CSV, executar a CNN, comparar com OpenCV e identificar regiões candidatas. A primeira inicialização baixa os pesos públicos fixados no [Hugging Face](https://huggingface.co/LuisFelipeRC/geonexo-models/tree/c18d1a24d48373c64ee9c64f471e9a3510178787). O [Streamlit original](https://geonexo.streamlit.app/) continua disponível no repositório de origem.

### Dados e validação

- **TATU-22.** Execute a reconstrução para comparar os erros dos dois métodos na mesma máscara artificial. Os erros usam a referência dos pixels ocultados e são calculados antes da abstenção.
- **ANTILOPE-37 · AMP09.** O recorte publicado tem duas linhas finais ausentes. A validação mostra a cobertura e a latência. O erro é indisponível por falta de referência.
- **CSV próprio.** O formato segue o [contrato de importação do motor](https://github.com/LuisFelipeRC1/geonexo-backend/blob/e00b2d995120455f750a157ef7a9924052f6c158/docs/IMPORT_CSV.md). A aplicação envia o arquivo à API local para cada análise. CSVs e anotações vivem na sessão do navegador e podem ser exportados com o resultado em JSON de esquema 1, CSV, PNG ou PDF pelo diálogo de impressão. A integração usa o esquema existente do motor e dispensa migração de dados.
- **Unidades e limites.** A versão WAID e a atribuição à Petrobras acompanham os resultados. A amplitude é exibida em dB nos recortes WAID. A profundidade conserva os valores publicados e o azimute usa índices de amostra. A geometria 3D é esquemática e o sinal MC Dropout mede divergência sem calibração probabilística. [Dados Petrobras WAID](https://github.com/petrobras/waid/tree/f8926d060cac24cdee37563546db85daf06a2859)
- **Assistente.** A síntese local usa o contexto da sessão. Para habilitar Gemini, configure `GEMINI_API_KEY` no ambiente do processo Python e, se necessário, `GEMINI_MODEL`. O serviço externo recebe apenas uma instrução fixa para o atalho escolhido em fonte WAID. Perguntas livres, anotações, matrizes e CSVs próprios ficam fora da chamada externa.

### Verificar o fluxo

No Windows, o Playwright usa o Chrome instalado e as versões de Firefox e WebKit baixadas pela suíte. Com a API rodando, execute a partir da raiz:

```powershell
$env:PYTHONPATH = (Resolve-Path backend).Path
.venv/Scripts/python.exe -m pytest -q server backend/tests
.venv/Scripts/python.exe -m ruff check --select F server backend/app backend/geonexo backend/tests backend/scripts
Push-Location frontend
npx playwright install firefox webkit
Pop-Location
$env:GEONEXO_TEST_URL = 'http://127.0.0.1:8000'
npm --prefix frontend test
```

Para usar o Vite em vez do build servido pelo FastAPI, mantenha o servidor de desenvolvimento ativo e configure `GEONEXO_TEST_URL` para `http://127.0.0.1:5173`. O workflow `GeoNexo` executa os mesmos cenários no Ubuntu com Chromium, Firefox e WebKit.

## Pesquisa e proposta

| Pasta | Conteúdo |
| --- | --- |
| [docs](docs/) | Enunciado, decisões da conversa, contexto de Sergipe e PDFs da proposta |
| [pesquisa](pesquisa/) | Artigos, referências técnicas e dados candidatos |
| [prototipo](prototipo/) | Escopo, plano de implementação e critérios de validação |
| [pitch](pitch/) | Fala de cinco minutos, sequência de slides e cenários de produtividade |
| [visuais](visuais/) | Enunciado com contatos ocultos, SVGs recuperados e galeria HTML |

- [PDF da proposta do hackathon](docs/entregaveis/Geonexo_Proposta_Hackathon_Cards.pdf) e [primeira versão](docs/entregaveis/Geonexo_Proposta_Hackathon.pdf).
- [Roteiro do pitch](pitch/roteiro.md) e [memória de cálculo](pitch/impacto.md).
- [História interativa do SEAP](visuais/impacto-seap.html), [simulador detalhado](visuais/impacto-seap-calculo.html) e [galeria](visuais/index.html). Para usar as interações, abra os arquivos HTML no navegador a partir de um clone do repositório.

GeoNexo é o nome usado na aplicação. GeoEcho AI e GeoVision aparecem no debate original.
