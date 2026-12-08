# 외부 라이브러리와 샘플 에셋

실행 패키지의 정확한 버전과 의존 관계는 package-lock.json에 있습니다. 아래 프로젝트의 저작권과 라이선스 고지를 유지합니다.

- Three.js: MIT, https://github.com/mrdoob/three.js/blob/dev/LICENSE
- Socket.IO / socket.io-client: MIT, https://github.com/socketio/socket.io/blob/main/LICENSE
- Vite: MIT, https://github.com/vitejs/vite/blob/main/LICENSE
- TypeScript: Apache-2.0, https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt
- tsx: MIT, https://github.com/privatenumber/tsx/blob/master/LICENSE

`apps/client/public/assets/models/tree-demo.glb`는 이 프로젝트의 `scripts/create-demo-tree.mjs`가 기본 geometry로 생성한 샘플입니다. 생성 코드를 함께 보관합니다. 외부 모델·음원은 확보 시 개별 출처와 이용조건을 추가합니다.

2026.11.04 적용한 `apps/client/public/assets/models/blender/*.glb`는 Blender 4.5.15 LTS에서 이 프로젝트의 `scripts/build_blender_assets.py`로 제작한 모델입니다. 편집 원본은 `asset-sources/blender/maeum-garden.blend`이며 별도의 외부 모델·텍스처를 가져오지 않았습니다. Blender 프로그램 자체의 이용조건은 [공식 라이선스 안내](https://www.blender.org/about/license/)를 참조합니다.

## 숲과 호수 환경음

미국 국립공원관리청(NPS)은 아래에 사용한 Sound Gallery 녹음을 퍼블릭 도메인으로 제공합니다. [Sound Gallery 이용 안내](https://www.nps.gov/subjects/sound/gallery.htm)

- `apps/client/public/assets/audio/woodland.mp3`에는 요세미티의 은둔지빠귀(NPS), 옐로스톤의 아메리카울새(NPS), 브라이스 캐니언의 새벽 새소리(Bryce Canyon National Park) 녹음 발췌를 사용했습니다. 앞뒤를 다듬고 음량과 좌우 위치를 조절한 뒤, 자체 합성한 잎사귀 소리를 섞었습니다. [Hermit Thrush](https://www.nps.gov/subjects/sound/sounds-hermit-thrush.htm) · [American Robin](https://www.nps.gov/subjects/sound/sounds-american-robin.htm) · [Dawn Chorus](https://www.nps.gov/subjects/sound/sounds-dawnchorus_bryce.htm)
- `apps/client/public/assets/audio/lakeshore.mp3`에는 뮤어 우즈의 시냇물 녹음(NPS)을 사용했습니다. 대역과 음량을 조절하고 짧은 물방울 소리를 섞어 게임 속 호숫가를 표현했습니다. 나뭇잎이 수면에 닿는 효과음은 프로그램에서 합성합니다. [Stream](https://www.nps.gov/subjects/sound/sounds-stream.htm)
