const _Docker = require('dockerode');
const _docker = new _Docker();

module.exports = async () => {
    const containers = await _docker.listContainers({ all: true });

    for (const containerInfo of containers) {
        if (containerInfo.Labels && containerInfo.Labels['test'] === 'true') {
            const container = _docker.getContainer(containerInfo.Id);
            await container.stop();
            await container.remove();
        }
    }

    console.log('Test containers stopped and removed.');
};
