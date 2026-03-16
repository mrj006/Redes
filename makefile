up:
	./scripts/cluster-start.sh
	./scripts/build-images.sh
	./scripts/deploy.sh

down:
	./scripts/destroy.sh