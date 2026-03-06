FROM your-registry.com/node:latest

WORKDIR /app


ENV REMOTE_HOST="your-git-server.com"
ENV REMOTE_PORT="your-port"

# buildah  build --net host -t your-registry.com/node:latest -f Dockerfile.base && buildah push your-registry.com/node:latest 
# 安装系统依赖
# RUN sed -i 's/deb.debian.org/mirrors.aliyun.com/g' /etc/apt/sources.list.d/debian.sources && \
#     apt-get update && \
#     apt-get install -y \
#     git \
#     buildah \
#     skopeo \
#     fuse-overlayfs \
#     slirp4netns \
#     uidmap   \ 
#     curl \
#     jq

RUN mkdir -p /root/.kube && mkdir -p /root/.ssh
# 复制源代码
COPY src ./src
COPY scripts ./scripts
COPY setup.sh package.json  tsconfig.json  ./
COPY ./k8s/kubectl /usr/local/bin
COPY ./k8s/config /root/.kube/
COPY ./k8s/id_ed25519 /root/.ssh/
COPY ./registries.conf /etc/containers/registries.conf
RUN chmod a+x /usr/local/bin/kubectl && ssh-keyscan -p "$REMOTE_PORT" "$REMOTE_HOST" >> ~/.ssh/known_hosts && \
    chmod 600 /root/.ssh/id_ed25519


# 配置 npm 使用国内镜像源
RUN npm config set registry https://registry.npmmirror.com/

# 安装依赖
RUN npm install



# 安装 TypeScript 全局
RUN npm install -g typescript tsc-alias

# 构建项目
RUN npm run build

# 设置入口
ENTRYPOINT ["node", "build/index.js"]