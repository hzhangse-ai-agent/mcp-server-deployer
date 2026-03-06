# 在包含 Dockerfile 和 models--Xenova--... 目录的父目录执行
buildah build -t your-registry.com/bge-base-model:v1.5 -f Dockerfile .
buildah push your-registry.com/bge-base-model:v1.5
# 注意最后的 . 表示构建上下文
