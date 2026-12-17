class Highscore {
    constructor() {
        this.rankings = [];
        this.maxRankings = 10;
        this.currentName = ['A', 'A', 'A'];
        this.currentLetterIndex = 0;
        this.isEnteringName = false;
        this.lastLetterChangeTime = 0;
        this.letterCycleInterval = 3000;
        this.currentScore = 0;
        this.firstButtonPress = false;
        this.holdExitDuration = 1000;
        this.holdExitStart = 0;
        this.holdExitProgress = 0;
        this.restartTimer = null;
        this.loadRankings();
    }

    cancelTimers() {
        if (this.restartTimer) {
            clearTimeout(this.restartTimer);
            this.restartTimer = null;
        }
        this.holdExitStart = 0;
        this.holdExitProgress = 0;
    }

    isKeyUHeld() {
        return !!window.vuelaKeyUHeld || (typeof keyIsDown === 'function' && keyIsDown(85));
    }

    update() {
        let now = performance.now();

        // Mantener apretada la U en la pantalla de RANKING (5 o 6) vuelve a la pantalla INICIAL
        if (this.isKeyUHeld()) {
            if (!this.holdExitStart) {
                this.holdExitStart = now;
            }
            let heldMs = now - this.holdExitStart;
            this.holdExitProgress = constrain(heldMs / this.holdExitDuration, 0, 1);

            // Pausa el contador de 3s mientras mantenes apretada la U para volver
            if (this.isEnteringName && this.firstButtonPress && heldMs > 120) {
                this.lastLetterChangeTime = millis();
            }

            if (heldMs >= this.holdExitDuration) {
                this.cancelTimers();
                this.isEnteringName = false;
                restart();
                return;
            }
        } else {
            this.holdExitStart = 0;
            this.holdExitProgress = 0;
        }

        if(!this.isEnteringName) return;

        if(this.firstButtonPress) {
            let currentTime = millis();
            if(currentTime - this.lastLetterChangeTime > this.letterCycleInterval) {
                this.advanceToNextPosition();
                this.lastLetterChangeTime = currentTime;
            }
        }
    }
    
    display() {
        push();
        textFont(pixelFont);
        textAlign(CENTER, CENTER);
        rectMode(CENTER);
        
        let marco = min(width, height) * 0.85;
        fill(0);
        rect(width/2, height/2, marco + 60, marco + 60);
        fill(255);
        rect(width/2, height/2, marco + 40, marco + 40);
        fill(130, 117, 154);
        rect(width/2, height/2, marco, marco);
        
        let t = millis() * 0.003;
        
        textSize(marco * 0.105);
        fill(0, 0, 0, 210);
        text("RANKING", width/2 + 4, height/2 - marco * 0.415 + 4);
        fill(254, 235, 44);
        text("RANKING", width/2, height/2 - marco * 0.415);
        
        if(!this.isEnteringName) {
            textSize(marco * 0.045);
            fill(255);
            let startY = height/2 - marco * 0.28;
            let lineHeight = marco * 0.055;
            
            for(let i = 0; i < min(this.rankings.length, this.maxRankings); i++) {
                let rank = this.rankings[i];
                let y = startY + i * lineHeight;
                
                let rankColor = i < 3 ? getPamiColor(i / 10) : color(255);
                fill(rankColor);
                
                text((i + 1) + ". " + rank.name + " - " + rank.score, width/2, y);
            }
        }
        
        if(this.isEnteringName) {
            textSize(marco * 0.068);
            fill(0, 0, 0, 200);
            text("INGRESA TU NOMBRE", width/2 + 3, height/2 - marco * 0.15 + 3);
            fill(254, 235, 44);
            text("INGRESA TU NOMBRE", width/2, height/2 - marco * 0.15);
            
            let letterSize = marco * 0.15;
            let letterSpacing = marco * 0.12;
            let totalWidth = letterSpacing * 2;
            let startX = width/2 - totalWidth/2;
            
            for(let i = 0; i < 3; i++) {
                let x = startX + i * letterSpacing;
                let y = height/2 + marco * 0.05;
                
                if(i === this.currentLetterIndex) {
                    fill(255, 161, 8);
                    rect(x, y, letterSize * 0.9, letterSize * 0.9);
                    fill(0);
                    rect(x, y, letterSize * 0.75, letterSize * 0.75);
                    
                    let pulse = 1 + sin(t * 8) * 0.1;
                    textSize(letterSize * 0.6 * pulse);
                    fill(254, 235, 44);
                } else {
                    fill(255);
                    rect(x, y, letterSize * 0.9, letterSize * 0.9);
                    fill(130, 117, 154);
                    rect(x, y, letterSize * 0.75, letterSize * 0.75);
                    
                    textSize(letterSize * 0.6);
                    fill(255);
                }
                
                text(this.currentName[i], x, y);
            }
            
            fill(255);
            textSize(marco * 0.03);
            text("APRETA PARA CAMBIAR LETRA", width/2, height/2 + marco * 0.19);
            
            let timeLeft;
            if(!this.firstButtonPress) {
                timeLeft = 3;
            } else {
                timeLeft = ceil((this.letterCycleInterval - (millis() - this.lastLetterChangeTime)) / 1000);
            }
            textSize(marco * 0.055);
            fill(255, 161, 8);
            text(timeLeft + "s", width/2, height/2 + marco * 0.26);
        }

        // Indicador + barra de progreso al mantener U para volver a pantalla inicial
        let hintY = height/2 + marco * 0.37;
        textSize(marco * 0.026);
        fill(this.holdExitProgress > 0.02 ? color(254, 235, 44) : color(255, 255, 255, 210));
        text(
            this.holdExitProgress > 0.02 ? "VOLVIENDO AL INICIO..." : "MANTENE [U] PARA VOLVER AL INICIO",
            width/2,
            hintY
        );

        if (this.holdExitProgress > 0.02) {
            let barW = marco * 0.56;
            let barH = max(10, marco * 0.024);
            let barY = height/2 + marco * 0.425;
            fill(0, 0, 0, 170);
            rect(width/2, barY, barW + 6, barH + 6);
            rectMode(CORNER);
            fill(254, 235, 44);
            rect(width/2 - barW/2, barY - barH/2, barW * this.holdExitProgress, barH);
            rectMode(CENTER);
        }
        
        pop();
    }
    
    changeLetter() {
        let charCode = this.currentName[this.currentLetterIndex].charCodeAt(0);
        charCode++;
        if(charCode > 90) charCode = 65;
        this.currentName[this.currentLetterIndex] = String.fromCharCode(charCode);
    }
    
    previousLetter() {
        let charCode = this.currentName[this.currentLetterIndex].charCodeAt(0);
        charCode--;
        if(charCode < 65) charCode = 90;
        this.currentName[this.currentLetterIndex] = String.fromCharCode(charCode);
    }
    
    advanceToNextPosition() {
        if(!this.isEnteringName) return;
        
        this.currentLetterIndex++;
        this.lastLetterChangeTime = millis();
        
        if(this.currentLetterIndex >= 3) {
            this.saveRanking();
            this.isEnteringName = false;
            this.cancelTimers();
            this.restartTimer = setTimeout(() => {
                this.restartTimer = null;
                if (pantalla == 5 || pantalla == 6) {
                    restart();
                }
            }, 3000);
        }
    }
    
    confirmLetter() {
        if(!this.isEnteringName) return;
        
        if(!this.firstButtonPress) {
            this.firstButtonPress = true;
            this.lastLetterChangeTime = millis();
        }
        
        this.changeLetter();
        this.lastLetterChangeTime = millis();
    }
    
    previousLetterInput() {
        if(!this.isEnteringName) return;
        
        if(!this.firstButtonPress) {
            this.firstButtonPress = true;
            this.lastLetterChangeTime = millis();
        }
        
        this.previousLetter();
        this.lastLetterChangeTime = millis();
    }
    
    startNameEntry(score) {
        this.cancelTimers();
        this.loadRankings();
        this.currentScore = score;
        this.isEnteringName = true;
        this.currentLetterIndex = 0;
        this.currentName = ['A', 'A', 'A'];
        this.lastLetterChangeTime = millis();
        this.firstButtonPress = false;
    }

    openRankingView() {
        this.cancelTimers();
        this.isEnteringName = false;
        this.loadRankings();
    }
    
    checkIfInTop10(score) {
        if (this.rankings.length < this.maxRankings) return true;
        let tenth = this.rankings[this.maxRankings - 1];
        return score > (tenth ? (Number(tenth.score) || 0) : 0);
    }
    
    saveRanking() {
        let name = this.currentName.join('');
        let score = Number(this.currentScore) || 0;

        // Actualizacion inmediata en pantalla mientras persiste en rankings.json
        this.rankings.push({ name: name, score: score, date: new Date().toISOString() });
        this.rankings.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));

        // Guardado atomico en el servidor: nunca borra ni pisa puntajes previos
        fetch('/api/rankings/add', {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name, score: score })
        })
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                if (data && Array.isArray(data.rankings)) {
                    this.rankings = data.rankings;
                }
            })
            .catch(err => console.warn('[Highscore] Error guardando rankings.json:', err));
    }
    
    loadRankings() {
        fetch('/api/rankings?_=' + Date.now(), { cache: 'no-store' })
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                if (data && Array.isArray(data.rankings)) {
                    this.rankings = data.rankings;
                }
            })
            .catch(() => {
                fetch('rankings.json?_=' + Date.now(), { cache: 'no-store' })
                    .then(r => r.ok ? r.json() : null)
                    .then(arr => {
                        if (Array.isArray(arr)) this.rankings = arr;
                    })
                    .catch(() => {});
            });
    }
}
