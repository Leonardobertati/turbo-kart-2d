# Turbo Kart 2D

Jogo de corrida arcade 2D com visão superior feito apenas com HTML, CSS e JavaScript puro.

## Como jogar

Abra o arquivo `index.html` diretamente em um navegador moderno. Não é necessário instalar dependências, usar Node.js, npm, Vite ou qualquer framework.

## Controles

- Segure **Espaço** para acelerar.
- Solte **Espaço** para desacelerar gradualmente.
- Use **Seta Esquerda** e **Seta Direita** para virar.

## Recursos

- Física arcade com aceleração progressiva, inércia, atrito, curvas suaves e drift leve.
- Competidores IA que seguem a pista, variam velocidade e cometem pequenos erros.
- Pista top-down com grama, bordas, obstáculos e áreas de turbo.
- Penalidade ao sair da pista.
- Colisões com cones, pneus e barreiras, com impacto visual e perda de controle.
- Partículas de poeira, marcas de derrapagem, brilho de turbo e câmera suave.
- HUD com posição, velocidade, volta, cronômetro e indicador de turbo.
- Tela inicial, vitória, derrota e reinício.
- Áudio gerado em tempo real com Web Audio API.

## Publicação no GitHub Pages

Este repositório inclui um workflow em `.github/workflows/pages.yml` que publica os arquivos estáticos da raiz do projeto no GitHub Pages. Depois de fazer merge para `main`, abra **Settings → Pages** no GitHub e selecione **GitHub Actions** como fonte de publicação.

Se a página mostrar o conteúdo do `README.md` em vez do jogo, isso indica que o Pages está usando uma versão/branch sem `index.html` ou uma configuração antiga. Confirme que o commit mais recente está no branch publicado e execute novamente o workflow **Deploy Turbo Kart 2D to GitHub Pages**.
