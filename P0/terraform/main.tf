resource "aws_vpc" "redes-p0-vpc" {
  cidr_block = "172.16.0.0/16"

  tags = {
    Project = "redes-p0"
  }
}

resource "aws_subnet" "redes-p0-public-subnet" {
  vpc_id            = aws_vpc.redes-p0-vpc.id
  cidr_block        = "172.16.0.0/24"
  map_public_ip_on_launch = true
  availability_zone = var.az

  tags = {
    Project = "redes-p0"
  }
}

resource "aws_internet_gateway" "redes-p0-igw" {
  vpc_id = aws_vpc.redes-p0-vpc.id
  
  tags = {
    Project = "redes-p0"
  }
}

resource "aws_route_table" "redes-p0-public-rt" {
  vpc_id = aws_vpc.redes-p0-vpc.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.redes-p0-igw.id
  }

  tags = {
    Project = "redes-p0"
  }
}

resource "aws_route_table_association" "redes-p0-public-assoc" {
  subnet_id      = aws_subnet.redes-p0-public-subnet.id
  route_table_id = aws_route_table.redes-p0-public-rt.id
}

resource "aws_network_interface" "redes-p0-eni" {
  subnet_id   = aws_subnet.redes-p0-public-subnet.id
  security_groups = [aws_security_group.redes-p0.id]
  private_ips = ["172.16.0.10"]

  tags = {
    Project = "redes-p0"
  }
}

resource "aws_security_group" "redes-p0" {
  name        = "redes-p0-sg"
  description = "Allow HTTP, SSH, SIP and RTP traffic"
  vpc_id      = aws_vpc.redes-p0-vpc.id

  egress {
    description = "SG internal traffic"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    self        = true
  }

  ingress {
    description = "SSH from anywhere"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "Controller from anywhere"
    from_port   = 30080
    to_port     = 30080
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "SIP from anywhere"
    from_port   = 30560
    to_port     = 30560
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "Apache 1,2 from anywhere"
    from_port   = 30880
    to_port     = 30881
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "SIP RTP range from anywhere"
    from_port   = 31000
    to_port     = 31100
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Project = "redes-p0"
  }
}

resource "aws_instance" "redes-p0-cluster" {
  ami           = "ami-0b6c6ebed2801a5cb"
  instance_type = "m7i-flex.large"
  key_name      = "ec2-tutorial"

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
    delete_on_termination = true
  }

  primary_network_interface {
    network_interface_id = aws_network_interface.redes-p0-eni.id
  }

  user_data = <<-EOF1
              #!/bin/bash
              set -e

              # Install Docker
              sudo apt-get update -y
              sudo apt-get install -y docker.io
              sudo systemctl start docker
              sudo systemctl enable docker
              sudo usermod -aG docker ubuntu

              # Install kubectl
              curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
              sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl

              # Install Kind
              curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.22.0/kind-linux-amd64
              chmod +x ./kind
              sudo mv ./kind /usr/local/bin/kind

              # Kind cluster yaml
              $(cat <<-EOF2 > config.yaml
              kind: Cluster
              apiVersion: kind.x-k8s.io/v1alpha4
              nodes:
              - role: control-plane
                extraPortMappings:
                - containerPort: 30080
                  hostPort: 30080
                  protocol: TCP
                - containerPort: 30880
                  hostPort: 30880
                  protocol: TCP
                - containerPort: 30881
                  hostPort: 30881
                  protocol: TCP
                - containerPort: 30560
                  hostPort: 30560
                  protocol: UDP
                - containerPort: 31000
                  hostPort: 31000
                  protocol: UDP
                - containerPort: 31001
                  hostPort: 31001
                  protocol: UDP
                - containerPort: 31002
                  hostPort: 31002
                  protocol: UDP
                - containerPort: 31003
                  hostPort: 31003
                  protocol: UDP
                - containerPort: 31004
                  hostPort: 31004
                  protocol: UDP
                - containerPort: 31005
                  hostPort: 31005
                  protocol: UDP
                - containerPort: 31006
                  hostPort: 31006
                  protocol: UDP
                - containerPort: 31007
                  hostPort: 31007
                  protocol: UDP
                - containerPort: 31008
                  hostPort: 31008
                  protocol: UDP
                - containerPort: 31009
                  hostPort: 31009
                  protocol: UDP
                - containerPort: 31010
                  hostPort: 31010
                  protocol: UDP
                - containerPort: 31011
                  hostPort: 31011
                  protocol: UDP
                - containerPort: 31012
                  hostPort: 31012
                  protocol: UDP
                - containerPort: 31013
                  hostPort: 31013
                  protocol: UDP
                - containerPort: 31014
                  hostPort: 31014
                  protocol: UDP
                - containerPort: 31015
                  hostPort: 31015
                  protocol: UDP
                - containerPort: 31016
                  hostPort: 31016
                  protocol: UDP
                - containerPort: 31017
                  hostPort: 31017
                  protocol: UDP
                - containerPort: 31018
                  hostPort: 31018
                  protocol: UDP
                - containerPort: 31019
                  hostPort: 31019
                  protocol: UDP
                - containerPort: 31020
                  hostPort: 31020
                  protocol: UDP
                - containerPort: 31021
                  hostPort: 31021
                  protocol: UDP
                - containerPort: 31022
                  hostPort: 31022
                  protocol: UDP
                - containerPort: 31023
                  hostPort: 31023
                  protocol: UDP
                - containerPort: 31024
                  hostPort: 31024
                  protocol: UDP
                - containerPort: 31025
                  hostPort: 31025
                  protocol: UDP
                - containerPort: 31026
                  hostPort: 31026
                  protocol: UDP
                - containerPort: 31027
                  hostPort: 31027
                  protocol: UDP
                - containerPort: 31028
                  hostPort: 31028
                  protocol: UDP
                - containerPort: 31029
                  hostPort: 31029
                  protocol: UDP
                - containerPort: 31030
                  hostPort: 31030
                  protocol: UDP
                - containerPort: 31031
                  hostPort: 31031
                  protocol: UDP
                - containerPort: 31032
                  hostPort: 31032
                  protocol: UDP
                - containerPort: 31033
                  hostPort: 31033
                  protocol: UDP
                - containerPort: 31034
                  hostPort: 31034
                  protocol: UDP
                - containerPort: 31035
                  hostPort: 31035
                  protocol: UDP
                - containerPort: 31036
                  hostPort: 31036
                  protocol: UDP
                - containerPort: 31037
                  hostPort: 31037
                  protocol: UDP
                - containerPort: 31038
                  hostPort: 31038
                  protocol: UDP
                - containerPort: 31039
                  hostPort: 31039
                  protocol: UDP
                - containerPort: 31040
                  hostPort: 31040
                  protocol: UDP
                - containerPort: 31041
                  hostPort: 31041
                  protocol: UDP
                - containerPort: 31042
                  hostPort: 31042
                  protocol: UDP
                - containerPort: 31043
                  hostPort: 31043
                  protocol: UDP
                - containerPort: 31044
                  hostPort: 31044
                  protocol: UDP
                - containerPort: 31045
                  hostPort: 31045
                  protocol: UDP
                - containerPort: 31046
                  hostPort: 31046
                  protocol: UDP
                - containerPort: 31047
                  hostPort: 31047
                  protocol: UDP
                - containerPort: 31048
                  hostPort: 31048
                  protocol: UDP
                - containerPort: 31049
                  hostPort: 31049
                  protocol: UDP
                - containerPort: 31050
                  hostPort: 31050
                  protocol: UDP
                - containerPort: 31051
                  hostPort: 31051
                  protocol: UDP
                - containerPort: 31052
                  hostPort: 31052
                  protocol: UDP
                - containerPort: 31053
                  hostPort: 31053
                  protocol: UDP
                - containerPort: 31054
                  hostPort: 31054
                  protocol: UDP
                - containerPort: 31055
                  hostPort: 31055
                  protocol: UDP
                - containerPort: 31056
                  hostPort: 31056
                  protocol: UDP
                - containerPort: 31057
                  hostPort: 31057
                  protocol: UDP
                - containerPort: 31058
                  hostPort: 31058
                  protocol: UDP
                - containerPort: 31059
                  hostPort: 31059
                  protocol: UDP
                - containerPort: 31060
                  hostPort: 31060
                  protocol: UDP
                - containerPort: 31061
                  hostPort: 31061
                  protocol: UDP
                - containerPort: 31062
                  hostPort: 31062
                  protocol: UDP
                - containerPort: 31063
                  hostPort: 31063
                  protocol: UDP
                - containerPort: 31064
                  hostPort: 31064
                  protocol: UDP
                - containerPort: 31065
                  hostPort: 31065
                  protocol: UDP
                - containerPort: 31066
                  hostPort: 31066
                  protocol: UDP
                - containerPort: 31067
                  hostPort: 31067
                  protocol: UDP
                - containerPort: 31068
                  hostPort: 31068
                  protocol: UDP
                - containerPort: 31069
                  hostPort: 31069
                  protocol: UDP
                - containerPort: 31070
                  hostPort: 31070
                  protocol: UDP
                - containerPort: 31071
                  hostPort: 31071
                  protocol: UDP
                - containerPort: 31072
                  hostPort: 31072
                  protocol: UDP
                - containerPort: 31073
                  hostPort: 31073
                  protocol: UDP
                - containerPort: 31074
                  hostPort: 31074
                  protocol: UDP
                - containerPort: 31075
                  hostPort: 31075
                  protocol: UDP
                - containerPort: 31076
                  hostPort: 31076
                  protocol: UDP
                - containerPort: 31077
                  hostPort: 31077
                  protocol: UDP
                - containerPort: 31078
                  hostPort: 31078
                  protocol: UDP
                - containerPort: 31079
                  hostPort: 31079
                  protocol: UDP
                - containerPort: 31080
                  hostPort: 31080
                  protocol: UDP
                - containerPort: 31081
                  hostPort: 31081
                  protocol: UDP
                - containerPort: 31082
                  hostPort: 31082
                  protocol: UDP
                - containerPort: 31083
                  hostPort: 31083
                  protocol: UDP
                - containerPort: 31084
                  hostPort: 31084
                  protocol: UDP
                - containerPort: 31085
                  hostPort: 31085
                  protocol: UDP
                - containerPort: 31086
                  hostPort: 31086
                  protocol: UDP
                - containerPort: 31087
                  hostPort: 31087
                  protocol: UDP
                - containerPort: 31088
                  hostPort: 31088
                  protocol: UDP
                - containerPort: 31089
                  hostPort: 31089
                  protocol: UDP
                - containerPort: 31090
                  hostPort: 31090
                  protocol: UDP
                - containerPort: 31091
                  hostPort: 31091
                  protocol: UDP
                - containerPort: 31092
                  hostPort: 31092
                  protocol: UDP
                - containerPort: 31093
                  hostPort: 31093
                  protocol: UDP
                - containerPort: 31094
                  hostPort: 31094
                  protocol: UDP
                - containerPort: 31095
                  hostPort: 31095
                  protocol: UDP
                - containerPort: 31096
                  hostPort: 31096
                  protocol: UDP
                - containerPort: 31097
                  hostPort: 31097
                  protocol: UDP
                - containerPort: 31098
                  hostPort: 31098
                  protocol: UDP
                - containerPort: 31099
                  hostPort: 31099
                  protocol: UDP

              EOF2
              )

              # Create Kind Cluster (Wait for Docker to be ready)
              sleep 10
              sudo -u ubuntu kind create cluster --config=config.yaml --wait 120s

              # Install Helm
              curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4
              chmod 700 get_helm.sh
              ./get_helm.sh

              # Install project chart
              sudo -u ubuntu helm install p0test oci://ghcr.io/mrj006/redes-p0:0.1.0

              EOF1

  tags = {
    Name = "redes-p0"
  }
}
